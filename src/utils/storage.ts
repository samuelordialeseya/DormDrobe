import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const DB_NAME = 'DormDrobeDB';
const DB_VERSION = 1;
const STORE_NAME = 'wardrobe_store';

let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Returns a cached IndexedDB database connection on Web.
 * IndexedDB provides gigabytes of storage, avoiding the strict 5MB quota
 * of browser localStorage (crucial for local cutout photos).
 */
function getIndexedDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    try {
      if (typeof window === 'undefined' || !window.indexedDB) {
        return reject(new Error('IndexedDB not supported'));
      }
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    } catch (e) {
      reject(e);
    }
  });
  return dbPromise;
}


function warn() {
  window.dispatchEvent(new Event('dormdrobe:storage'));
}

// Commit all wardrobe records together. Wait for the transaction, not just put().
async function commit(entries: [string, string][], reset = false) {
  if (Platform.OS !== 'web') return AsyncStorage.multiSet(entries);
  try {
    const db = await getIndexedDB().catch(() => null);
    if (!db) {
      if (reset) {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('@dormdrobe/')) localStorage.removeItem(key);
        }
        throw Error('Local storage cleared. IndexedDB is unavailable. Clear browser site data to finish deletion.');
      }
      // Single-key fallback for browsers without IndexedDB.
      const data = JSON.parse(localStorage.getItem('@dormdrobe/fallback') || '{}');
      localStorage.setItem('@dormdrobe/fallback', JSON.stringify({...data,...Object.fromEntries(entries)}));
      return;
    }
    await new Promise<void>((resolve,reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || Error('Could not save wardrobe'));
      const store = tx.objectStore(STORE_NAME);
      if (reset) store.clear();
      for (const [key,value] of entries) store.put(value,key);
    });
    // Retire old duplicate copies only after the new record is durable.
    for (const [key] of entries) {
      try { localStorage.removeItem(key); } catch { /* restricted browser */ }
    }
  } catch (error) {
    warn();
    throw error;
  }
}

export const AppStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS !== 'web') return AsyncStorage.getItem(key);
    const db = await getIndexedDB().catch(() => null);
    try {
      if (!db && key === '@dormdrobe/current_location') {
        window.dispatchEvent(new Event('dormdrobe:fallback'));
      }
      if (db) {
        const value = await new Promise<string | undefined>((resolve,reject) => {
          const req = db.transaction(STORE_NAME).objectStore(STORE_NAME).get(key);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        if (value != null) return value;
      }
      const fallback = JSON.parse(localStorage.getItem('@dormdrobe/fallback') || '{}');
      return fallback[key] ?? localStorage.getItem(key);
    } catch (error) {
      warn();
      throw error;
    }
  },
  setItem(key: string, value: string) {
    return commit([[key,value]]);
  },
  commit,
  async erase() {
    // Keep only empty lists so first-run demo items do not reappear.
    await commit(['clothing','saved_outfits','wear_history'].map(k => ['@dormdrobe/'+k,'[]']), true);
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('@dormdrobe/')) localStorage.removeItem(key);
    }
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
