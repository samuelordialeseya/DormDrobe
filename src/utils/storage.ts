import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { fillPhotosInText, type Photos } from './photoRecords';

const DB_NAME = 'DormDrobeDB';
const DB_VERSION = 1;
const STORE_NAME = 'wardrobe_store';
const PREFIX = '@dormdrobe/';
/** localStorage record used only when a browser has no working IndexedDB. */
const FALLBACK_KEY = '@dormdrobe/fallback';
/** localStorage flag: this browser has saved a wardrobe in IndexedDB before. */
const USED_DB_KEY = '@dormdrobe/uses_indexeddb';
/** IndexedDB record that changes on every write, so tabs can tell they are stale. */
const REVISION_KEY = '@dormdrobe/revision';
/** Each photo has its own IndexedDB record, named by the reference in the clothing list. */
const PHOTO_PREFIX = '@dormdrobe/photo/';
const photoKey = (reference: string) => PHOTO_PREFIX + reference;
const photoKeys = () => IDBKeyRange.bound(PHOTO_PREFIX, PHOTO_PREFIX + '\uffff');
/** A clothing list that couldn't be read. Photos it mentions are kept for repair. */
const UNREADABLE_ITEMS_KEY = '@dormdrobe/clothing.unreadable';

export type StorageEntries = [string, string][];

const isWeb = Platform.OS === 'web';

/** Another tab saved after this one last read. Nothing was written. */
export class StaleTabError extends Error {
  constructor() {
    super('Your closet changed in another tab.');
    this.name = 'StaleTabError';
  }
}

// ─── localStorage helpers (it can throw when storage is restricted) ──
function readLocal(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function removeLocal(key: string) {
  try { localStorage.removeItem(key); } catch { /* restricted browser */ }
}
function clearLocal() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch { /* restricted browser */ }
}
function readFallback(): Record<string, string> {
  return JSON.parse(readLocal(FALLBACK_KEY) || '{}');
}
/** public/site.js listens for these and shows or hides the storage notice. */
function announce(event: 'storage' | 'storage-ok' | 'fallback') {
  window.dispatchEvent(new Event('dormdrobe:' + event));
}

// ─── IndexedDB connection ────────────────────────────────────────────
let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Shares one IndexedDB connection. A failed or closed connection is forgotten,
 * so the next read or write reconnects instead of failing until a reload.
 */
function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const forget = () => { if (dbPromise === attempt) dbPromise = null; };
  const attempt: Promise<IDBDatabase> = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB not supported'));
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = forget;
      db.onversionchange = () => { forget(); db.close(); };
      resolve(db);
    };
  });
  dbPromise = attempt;
  attempt.catch(forget);
  return attempt;
}

/**
 * Runs one transaction, reconnecting once if the browser dropped the connection.
 * `work` queues its requests and may return a function that reads their results.
 * Calling `fail` rolls everything back and rejects with that error.
 */
async function transact<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, fail: (error: unknown) => void) => () => T,
): Promise<T> {
  const begin = async () => (await openDB()).transaction(STORE_NAME, mode);
  let tx: IDBTransaction;
  try {
    tx = await begin();
  } catch (error: any) {
    if (error?.name !== 'InvalidStateError') throw error;
    dbPromise = null;
    tx = await begin();
  }
  return new Promise<T>((resolve, reject) => {
    let failure: unknown;
    const fail = (error: unknown) => { failure = error; tx.abort(); };
    tx.onabort = () => reject(failure || tx.error || Error('Could not save wardrobe'));
    const result = work(tx.objectStore(STORE_NAME), fail);
    // Wait for the transaction itself: a finished put() can still be rolled back.
    tx.oncomplete = () => resolve(result());
  });
}

/**
 * True when IndexedDB is usable, false to use the localStorage fallback.
 * Throws when this browser is known to hold a wardrobe in IndexedDB that can't be
 * reached right now: showing samples or saving elsewhere would hide the real one.
 */
async function databaseReady(): Promise<boolean> {
  try {
    await openDB();
    return true;
  } catch (error) {
    if (readLocal(USED_DB_KEY)) throw error;
    return false;
  }
}

// ─── Saving, and keeping tabs in step ────────────────────────────────
let revision: string | undefined;
let queue: Promise<unknown> = Promise.resolve();
const channel = isWeb && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('dormdrobe') : null;

export interface CommitOptions {
  /** Restoring and resetting replace whatever is stored, even if another tab saved. */
  replaceAll?: boolean;
  /** Remove every other record too. */
  erase?: boolean;
  /** Every photo the saved clothing list refers to. Needed whenever that list is saved. */
  photos?: Photos;
  /** Don't show the storage notice on failure, because the caller has another way. */
  quiet?: boolean;
}

/**
 * Set when a wardrobe from an older version couldn't be converted, usually for lack of
 * space. Photos then stay inside the clothing list until the next launch tries again.
 */
let photosInList = false;

const withPhotosInList = (entries: StorageEntries, photos?: Photos): StorageEntries =>
  photos?.size ? entries.map(([key, value]) => [key, fillPhotosInText(value, photos)]) : entries;

/** Within a save: adds photos that aren't stored yet and removes those no longer used. */
function savePhotos(store: IDBObjectStore, photos: Photos) {
  const damaged = store.get(UNREADABLE_ITEMS_KEY);
  const stored = store.getAllKeys(photoKeys());
  stored.onsuccess = () => {
    const existing = new Set(stored.result as string[]);
    for (const [reference, photo] of photos) {
      if (!existing.delete(photoKey(reference))) store.put(photo, photoKey(reference));
    }
    for (const key of existing) {
      if (!damaged.result?.includes(key.slice(PHOTO_PREFIX.length))) store.delete(key);
    }
  };
}

/**
 * Saves the given records together or not at all, in the order commits were made.
 * Rejects with StaleTabError, changing nothing, when another tab saved first.
 */
function commit(entries: StorageEntries, options: CommitOptions = {}): Promise<void> {
  const run = queue.then(() => write(entries, options));
  queue = run.catch(() => {});
  return run;
}

async function write(entries: StorageEntries, { replaceAll, erase, photos, quiet }: CommitOptions) {
  if (!isWeb) {
    await AsyncStorage.multiSet(withPhotosInList(entries, photos));
    return;
  }
  try {
    if (await databaseReady()) {
      const next = Date.now().toString(36) + Math.random().toString(36).slice(2);
      await transact('readwrite', (store, fail) => {
        const current = store.get(REVISION_KEY);
        current.onsuccess = () => {
          if (!replaceAll && !erase && current.result !== revision) {
            fail(new StaleTabError());
            return;
          }
          if (erase) store.clear();
          for (const [key, value] of photosInList ? withPhotosInList(entries, photos) : entries) store.put(value, key);
          if (photos && !photosInList) savePhotos(store, photos);
          store.put(next, REVISION_KEY);
        };
        return () => {};
      });
      revision = next;
      try { localStorage.setItem(USED_DB_KEY, '1'); } catch { /* restricted browser */ }
      // Retire old duplicate copies only after the new record is durable.
      for (const [key] of entries) removeLocal(key);
      channel?.postMessage('changed');
    } else if (erase) {
      clearLocal();
      throw Error('Local storage cleared. IndexedDB is unavailable. Clear browser site data to finish deletion.');
    } else {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify({ ...readFallback(), ...Object.fromEntries(withPhotosInList(entries, photos)) }));
    }
    announce('storage-ok');
  } catch (error) {
    if (!quiet && !(error instanceof StaleTabError)) announce('storage');
    throw error;
  }
}

export interface StoredRecords {
  records: Record<string, string | null>;
  photos: Photos;
}

async function readNow(keys: string[], adopt: boolean): Promise<StoredRecords> {
  const photos: Photos = new Map();
  if (!isWeb) return { records: Object.fromEntries(await AsyncStorage.multiGet(keys)), photos };
  let stored: Record<string, string | undefined>;
  if (await databaseReady()) {
    stored = await transact('readonly', (store) => {
      const requests = [...keys, REVISION_KEY].map((key) => [key, store.get(key)] as const);
      const names = store.getAllKeys(photoKeys());
      const images = store.getAll(photoKeys());
      return () => {
        names.result.forEach((key, i) => photos.set(String(key).slice(PHOTO_PREFIX.length), images.result[i]));
        return Object.fromEntries(requests.map(([key, request]) => [key, request.result]));
      };
    });
    if (adopt) revision = stored[REVISION_KEY];
  } else {
    announce('fallback');
    stored = readFallback();
  }
  // Versions before IndexedDB kept each record in localStorage.
  return { records: Object.fromEntries(keys.map((key) => [key, stored[key] ?? readLocal(key)])), photos };
}

export const AppStorage = {
  /**
   * Reads all wardrobe records from one consistent moment, to show them. From here on
   * this tab counts as up to date, so the caller must replace what is on screen.
   */
  read(keys: string[]): Promise<StoredRecords> {
    // Waits for earlier saves, so none of them can mistake what is read here for their own.
    const run = queue.then(() => readNow(keys, true));
    queue = run.catch(() => {});
    return run;
  },
  /** Reads records without treating this tab as up to date. */
  peek: (keys: string[]) => readNow(keys, false),

  commit,

  /** Goes on saving the way older versions did. The next launch tries to convert again. */
  keepPhotosInList() { photosInList = true; },

  /** Records saved while IndexedDB was unavailable, once it is available again. */
  async readStrandedFallback(): Promise<Record<string, string> | null> {
    if (!isWeb || !readLocal(FALLBACK_KEY) || !(await databaseReady())) return null;
    try { return readFallback(); } catch { return null; }
  },
  clearFallback: () => removeLocal(FALLBACK_KEY),

  /** Deletes everything DormDrobe stored in this browser. */
  async erase() {
    // Keep only empty lists so first-run demo items do not reappear.
    await commit(['clothing', 'saved_outfits', 'wear_history'].map((k) => [PREFIX + k, '[]']), { erase: true });
    clearLocal();
  },

  /** Calls back when another tab saved, or when this tab wakes up behind one. */
  onOtherTabChange(callback: () => void): () => void {
    if (!isWeb || typeof document === 'undefined') return () => {};
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        await queue;
        const stored: string | undefined = await transact('readonly', (store) => {
          const request = store.get(REVISION_KEY);
          return () => request.result;
        });
        if (stored !== revision) callback();
      } catch { /* the next read or write reports storage problems */ }
    };
    channel?.addEventListener('message', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      channel?.removeEventListener('message', check);
      document.removeEventListener('visibilitychange', check);
    };
  },
};

export async function requestPersistentStorage(): Promise<boolean> {
  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    navigator.storage.persist
  ) {
    try {
      const isPersisted = await navigator.storage.persist();
      console.log('[DormDrobe] Storage persistence status:', isPersisted ? 'Persistent' : 'Best-effort');
      return isPersisted;
    } catch (e) {
      console.warn('[DormDrobe] Could not request storage persistence:', e);
    }
  }
  return false;
}

/**
 * Checks if persistent storage is already granted.
 */
export async function isStoragePersisted(): Promise<boolean> {
  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    navigator.storage.persisted
  ) {
    try {
      return await navigator.storage.persisted();
    } catch {
      return false;
    }
  }
  return false;
}
