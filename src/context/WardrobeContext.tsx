import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import {
  ClothingItem,
  Location,
  Status,
  Category,
  SavedOutfit,
  WearLogEntry,
  ClosetSubTab,
  UnpackStatusAction,
  DIRTY_STATUSES,
  LOCATION_LABELS,
  LocationNames,
  DEFAULT_LOCATION_NAMES,
} from '../types/wardrobe';
import { MOCK_CLOTHING, sampleOutfits } from '../utils/mockData';
import { AppStorage, StaleTabError, type CommitOptions, type StorageEntries } from '../utils/storage';
import { fillPhotosInText, splitPhotos } from '../utils/photoRecords';
import { KEYS, WardrobeRecords, mergeStranded, readBackup, readStored, toEntries, BACKUP_FORMAT } from '../utils/records';
import SonnerToast, { ToastConfig } from '../components/SonnerToast';
import { toCloset, toLookbook, toPiece, toSettings, toWearLog } from '../utils/destinations';

// ─── Outfit slots that point at a clothing item ──────────────────────
const OUTFIT_SLOTS = ['topId', 'bottomId', 'shoesId', 'outerwearId', 'accessoriesId', 'socksId', 'underwearId'] as const;

// ─── Undo helper ─────────────────────────────────────────────────────
// Puts a removed entry back near where it was, without disturbing anything
// that was added or changed after it was removed.
function reinsertAt<T extends { id: string }>(list: T[], entry: T, index: number): T[] {
  if (list.some((x) => x.id === entry.id)) return list;
  const at = Math.max(0, Math.min(index, list.length));
  return [...list.slice(0, at), entry, ...list.slice(at)];
}

// ─── Context shape ───────────────────────────────────────────────────
interface WardrobeState {
  /** All clothing items (the single source of truth) */
  items: ClothingItem[];
  /** Synced user active location ("I'm currently at Dorm" vs "at Home") */
  currentLocation: Location;
  /** Which of the 3 Closet zones is showing (Home deep-links into these) */
  closetTab: ClosetSubTab;
  /** True while the Closet is in the "Pack Bag" checklist session */
  /** True while the full-screen step-by-step "Get Dressed" Wear Wizard is open */
  isWearWizardSession: boolean;
  /** Currently selected location filter (null = All) */
  locationFilter: Location | null;
  /** Currently selected status filter (null = All) */
  statusFilter: Status | null;
  /** Current search query */
  searchQuery: string;
  /** Whether to filter to only school uniform pieces */
  uniformFilter: boolean;
  /** True until saved data has been read. Stays true if reading failed, so nothing can be overwritten. */
  loading: boolean;
  /** True when saved data exists but could not be opened */
  loadFailed: boolean;
  /** Saved lookbook outfits */
  savedOutfits: SavedOutfit[];
  /** Historical wear logs */
  wearHistory: WearLogEntry[];
  /** User-customizable nicknames for Dorm, Home, and Bag */
  locationNames: LocationNames;

  // ── Actions ──────────────────────────────────────────────────────
  setCurrentLocation: (loc: Location) => void;
  setClosetTab: (tab: ClosetSubTab) => void;
  setIsWearWizardSession: (active: boolean) => void;
  setLocationFilter: (loc: Location | null) => void;
  setStatusFilter: (st: Status | null) => void;
  setSearchQuery: (q: string) => void;
  setUniformFilter: (val: boolean) => void;
  updateLocationNames: (names: Partial<LocationNames>) => Promise<void>;
  getLocationLabel: (loc: Location) => string;
  addItem: (item: ClothingItem) => void;
  /** Add multiple items in one batch (e.g. quantity x3) */
  addItems: (newItems: ClothingItem[]) => void;
  /** Duplicate an existing item with an incremented name */
  duplicateItem: (id: string) => void;
  updateItem: (id: string, patch: Partial<ClothingItem>) => void;
  /** Deletes a piece and returns a function that puts it (and its outfit slots) back */
  deleteItem: (id: string) => () => void;
  /** Batch: move selected items to a target location */
  batchMoveItems: (ids: string[], to: Location) => void;
  /**
   * Batch: set the status of specific items. When `toastMessage` is given, shows a
   * toast whose Undo restores each item's *own* previous status (and only those items).
   */
  batchSetStatusByIds: (ids: string[], newStatus: Status, toastMessage?: string) => void;
  /** 1-tap card action: Clean → Worn → In Laundry → Clean, with an Undo toast */
  advanceItemStatus: (id: string) => void;
  /**
   * Re-wear an already-worn piece: keeps it Worn, bumps `wearCount` by 1 and refreshes
   * `lastWornAt`. The caller is expected to have confirmed with the user first.
   */
  wearItemAgain: (id: string) => void;
  /**
   * Unpack Bag: moves all items in 'in_transit_bag' to target location.
   * `statusAction` decides what happens to dirty (worn / in-laundry) pieces.
   */
  unpackTransitBag: (toLocation: Location, statusAction?: UnpackStatusAction) => void;
  /** Lookbook: save an outfit combination */
  addSavedOutfit: (outfit: SavedOutfit) => void;
  /** Lookbook: remove an outfit */
  deleteSavedOutfit: (id: string) => void;
  /** Outfit History: log that an outfit was worn today */
  logOutfitWorn: (itemIds: string[], outfitName?: string, outfitId?: string) => void;
  /** Outfit History: delete a specific wear log entry */
  deleteWearLog: (id: string) => void;
  /** Reset all items, lookbook, and logs back to default seed data */
  resetToSeedData: () => Promise<void>;
  /** Clear all items, lookbook, and logs to test or start completely empty */
  clearAllData: () => Promise<void>;
  /** Sonner Toast: display a non-blocking toast with optional Undo action */
  showToast: (config: Omit<ToastConfig, 'id'>) => void;
  /** Export all wardrobe data, lookbooks, and logs as a formatted JSON string */
  exportBackup: () => Promise<string>;
  /** Restore all wardrobe data from a JSON backup string */
  restoreBackup: (jsonString: string) => Promise<{ success: boolean; count: number; droppedPhotos?: number; error?: string }>;
  /** Computed: filtered items based on current filters & search */
  filteredItems: ClothingItem[];
  /** Computed: count of items matching a query */
  countItems: (filter: {
    location?: Location;
    status?: Status;
    category?: Category;
  }) => number;
}

type RecordName = keyof WardrobeRecords;
const ALL_RECORDS = Object.keys(KEYS) as RecordName[];

/** Saves the named records, and the photos when the clothing list is one of them. */
function saveRecords(records: WardrobeRecords, names = ALL_RECORDS, options?: CommitOptions, extra: StorageEntries = []) {
  if (!names.includes('items')) return AppStorage.commit([...toEntries(records, names), ...extra], options);
  const { items, photos } = splitPhotos(records.items);
  return AppStorage.commit([...toEntries({ ...records, items }, names), ...extra], { ...options, photos });
}

const WardrobeContext = createContext<WardrobeState | null>(null);

// ─── Provider ────────────────────────────────────────────────────────
export function WardrobeProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [currentLocation, setCurrentLocationState] = useState<Location>('batangas_dorm');
  const [closetTab, setClosetTab] = useState<ClosetSubTab>('all');
  const [isWearWizardSession, setIsWearWizardSession] = useState(false);
  const [locationNames, setLocationNames] = useState<LocationNames>(DEFAULT_LOCATION_NAMES);
  const [locationFilter, setLocationFilter] = useState<Location | null>(null);
  const [statusFilter, setStatusFilter] = useState<Status | null>(null);
  const [uniformFilter, setUniformFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [wearHistory, setWearHistory] = useState<WearLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [toast, setToast] = useState<ToastConfig | null>(null);
  const currentLocationRef = useRef<Location>(currentLocation);
  currentLocationRef.current = currentLocation;

  // ── Toast helper ───────────────────────────────────────────────────
  const showToast = useCallback((config: Omit<ToastConfig, 'id'>) => {
    setToast({
      ...config,
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    });
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  // ── What is known to be saved ──────────────────────────────────────
  // The save effect below writes every record that differs from this. A null entry
  // means the last attempt failed, so the next change saves it again.
  const saved = useRef<{ [K in keyof WardrobeRecords]: WardrobeRecords[K] | null } | null>(null);
  // While stored data is being swapped in, on-screen changes must not be written over it.
  const swapping = useRef(false);
  const changedWhileSwapping = useRef(false);

  const showRecords = useCallback((records: WardrobeRecords) => {
    saved.current = { ...records };
    setItems(records.items);
    setSavedOutfits(records.outfits);
    setWearHistory(records.logs);
    setLocationNames(records.names);
    setCurrentLocationState(records.location);
  }, []);

  // ── Load from on-device storage (or seed with sample data) ────────
  const loadOnce = useCallback(async () => {
    const { records: raw, photos } = await AppStorage.read(Object.values(KEYS));
    const stranded = await AppStorage.readStrandedFallback();
    // Everything lives in the fallback when the main storage never held a wardrobe.
    const loaded = readStored(stranded && raw[KEYS.items] == null ? { ...raw, ...stranded } : raw, photos);
    let records: WardrobeRecords = loaded;
    let changed: RecordName[] = loaded.changed;
    let recovered = 0;
    if (stranded) {
      if (raw[KEYS.items] != null) {
        const result = mergeStranded(loaded, readStored({ [KEYS.outfits]: '[]', [KEYS.items]: '[]', ...stranded }, new Map()));
        records = result.merged;
        recovered = result.added;
      }
      changed = ALL_RECORDS;
    }
    // Keep the original text of anything unreadable, in the same save that replaces it.
    const unreadable = loaded.unreadable.map(
      (name): [string, string] => [`${KEYS[name]}.unreadable`, raw[KEYS[name]] ?? ''],
    );
    const convert = loaded.hasPhotosInList;
    if (changed.length || unreadable.length || convert) {
      const names = convert ? [...new Set<RecordName>([...changed, 'items'])] : changed;
      try {
        await saveRecords(records, names, { quiet: convert }, unreadable);
      } catch (error) {
        if (!convert || error instanceof StaleTabError) throw error;
        // Not enough space for the new layout, most likely. The old one still works.
        console.warn('[DormDrobe] Photos were not moved to their own records:', error);
        AppStorage.keepPhotosInList();
        if (changed.length || unreadable.length) await saveRecords(records, names, {}, unreadable);
      }
    }
    if (stranded) AppStorage.clearFallback();
    showRecords(records);
    if (unreadable.length) {
      showToast({
        message: "Some saved data couldn't be read. The original was kept and is included when you export a backup.",
        type: 'warning',
        to: toSettings,
        duration: 12000,
      });
    } else if (recovered) {
      showToast({ message: `Recovered ${recovered} change${recovered > 1 ? 's' : ''} saved while storage was limited`, type: 'success', to: toCloset() });
    }
  }, [showRecords, showToast]);

  /** Two tabs opening together can both have something to save; the later one rereads. */
  const load = useCallback(async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await loadOnce();
      } catch (error) {
        if (!(error instanceof StaleTabError) || attempt === 5) throw error;
      }
    }
  }, [loadOnce]);

  useEffect(() => {
    load().then(
      () => setLoading(false),
      (err) => {
        console.warn('[DormDrobe] Load error:', err);
        setLoadFailed(true);
        if (typeof document !== 'undefined') window.dispatchEvent(new Event('dormdrobe:load-error'));
      },
    );
  }, [load]);

  // ── Saving ─────────────────────────────────────────────────────────
  const reloadFromOtherTab = useCallback(async (lostChange = false) => {
    if (swapping.current) return;
    swapping.current = true;
    changedWhileSwapping.current = lostChange;
    try {
      await load();
      if (changedWhileSwapping.current) {
        showToast({ message: 'Your closet changed in another tab, so your last change was not saved. Please try it again.', type: 'warning', to: toCloset(), duration: 8000 });
      }
    } catch (err) {
      console.warn('[DormDrobe] Reload error:', err);
    } finally {
      swapping.current = false;
    }
  }, [load, showToast]);

  // The one place edits are saved. It runs after React settles, so everything a tap
  // changed (piece, outfit, wear log) goes into a single all-or-nothing save.
  useEffect(() => {
    const before = saved.current;
    if (!before) return;
    const now: WardrobeRecords = {
      items, outfits: savedOutfits, logs: wearHistory, names: locationNames, location: currentLocation as WardrobeRecords['location'],
    };
    const changed = (Object.keys(now) as (keyof WardrobeRecords)[]).filter((name) => now[name] !== before[name]);
    if (!changed.length) return;
    if (swapping.current) {
      changedWhileSwapping.current = true;
      return;
    }
    saved.current = now;
    saveRecords(now, changed).catch((err) => {
      if (err instanceof StaleTabError) {
        reloadFromOtherTab(true);
        return;
      }
      console.warn('[DormDrobe] Failed to save', err);
      for (const name of changed) if (saved.current) saved.current = { ...saved.current, [name]: null };
      // Replaces the "done" message this change already showed.
      showToast({ message: "That change isn't saved yet. Export a backup in Settings before you leave.", type: 'warning', to: toSettings, duration: 8000 });
    });
  }, [items, savedOutfits, wearHistory, locationNames, currentLocation, reloadFromOtherTab, showToast]);

  /** Restore, reset and clear: replaces stored records first, then what is on screen. */
  const replaceRecords = useCallback(async (records: WardrobeRecords) => {
    swapping.current = true;
    try {
      await saveRecords(records, ALL_RECORDS, { replaceAll: true });
      showRecords(records);
    } finally {
      swapping.current = false;
    }
  }, [showRecords]);

  useEffect(() => {
    if (loading) return;
    return AppStorage.onOtherTabChange(() => reloadFromOtherTab());
  }, [loading, reloadFromOtherTab]);

  // Wear Log entries for a single piece worn on its own (Closet card / detail sheet).
  // Returns the entry id so Undo can remove exactly that entry.
  const addSingleWearLog = useCallback(
    (item: ClothingItem, wornAt: string): string => {
      const entry: WearLogEntry = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        outfitName: item.name,
        itemIds: [item.id],
        wornAt,
        location: item.location === 'in_transit_bag' ? currentLocationRef.current : item.location,
      };
      setWearHistory((prev) => {
        const next = [entry, ...prev];
        return next;
      });
      return entry.id;
    },
    [],
  );

  const removeWearLogEntry = useCallback(
    (id: string) => {
      setWearHistory((prev) => {
        const next = prev.filter((l) => l.id !== id);
        return next;
      });
    },
    [],
  );

  const setCurrentLocation = useCallback((loc: Location) => {
    setCurrentLocationState(loc);
  }, []);

  // ── CRUD ──────────────────────────────────────────────────────────
  const addItem = useCallback(
    (item: ClothingItem) => {
      setItems((prev) => {
        const next = [item, ...prev];
        return next;
      });

    },
    [],
  );

  const addItems = useCallback(
    (newItems: ClothingItem[]) => {
      if (newItems.length === 0) return;
      setItems((prev) => {
        const next = [...newItems, ...prev];
        return next;
      });


      showToast({
        message: `Added ${newItems.length} items to wardrobe`,
        type: 'success',
        to: toCloset('all', newItems),
        action: {
          label: 'Undo',
          onPress: () => {
            const addedIds = new Set(newItems.map((i) => i.id));
            setItems((prev) => {
              const next = prev.filter((i) => !addedIds.has(i.id));
              return next;
            });
          },
        },
      });
    },
    [showToast],
  );

  const duplicateItem = useCallback(
    (id: string) => {
      const target = items.find((it) => it.id === id);
      if (!target) return;

      let newName = target.name;
      const numMatch = target.name.match(/^(.*?)\s*#(\d+)$/);
      if (numMatch) {
        const base = numMatch[1];
        const nextNum = parseInt(numMatch[2], 10) + 1;
        newName = `${base} #${nextNum}`;
      } else {
        newName = `${target.name} #2`;
      }

      const duplicate: ClothingItem = {
        ...target,
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: newName,
        createdAt: new Date().toISOString(),
      };

      setItems((prev) => {
        const next = [duplicate, ...prev];
        return next;
      });


      showToast({
        message: `Duplicated as "${newName}"`,
        type: 'success',
        to: toPiece(duplicate.id),
        action: {
          label: 'Undo',
          onPress: () => {
            setItems((prev) => {
              const next = prev.filter((it) => it.id !== duplicate.id);
              return next;
            });
          },
        },
      });
    },
    [items, showToast],
  );

  const updateItem = useCallback(
    (id: string, patch: Partial<ClothingItem>) => {
      setItems((prev) => {
        const next = prev.map((it) =>
          it.id === id ? { ...it, ...patch } : it,
        );
        return next;
      });

    },
    [],
  );

  const deleteItem = useCallback(
    (id: string) => {
      const index = items.findIndex((it) => it.id === id);
      const target = items[index];
      const outfitsBefore = new Map(savedOutfits.map((o) => [o.id, o]));

      setItems((prev) => {
        const next = prev.filter((it) => it.id !== id);
        return next;
      });
      // Clear the deleted piece from every slot it occupies (not just the first match)
      setSavedOutfits((prev) => {
        const next = prev.map((o) => {
          const cleared = { ...o };
          for (const slot of OUTFIT_SLOTS) if (o[slot] === id) cleared[slot] = '';
          return cleared;
        });
        return next;
      });

      return () => {
        if (!target) return;
        setItems((prev) => {
          const next = reinsertAt(prev, target, index);
          return next;
        });
        // Put the piece back in its outfits, unless that slot was filled since.
        setSavedOutfits((prev) => {
          const next = prev.map((o) => {
            const restored = { ...o };
            for (const slot of OUTFIT_SLOTS) {
              if (!o[slot] && outfitsBefore.get(o.id)?.[slot] === id) restored[slot] = id;
            }
            return restored;
          });
          return next;
        });
      };
    },
    [items, savedOutfits],
  );

  // ── Batch ops ─────────────────────────────────────────────────────
  const batchMoveItems = useCallback(
    (ids: string[], to: Location) => {
      setItems((prev) => {
        const idSet = new Set(ids);
        const next = prev.map((it) =>
          idSet.has(it.id) ? { ...it, location: to } : it,
        );
        return next;
      });

    },
    [],
  );

  // Writes an explicit status + wearCount per item (state + storage). No toast.
  // Used for Undo so every item gets back its *own* previous status and wear count.
  const writeStatusAndWear = useCallback(
    (entries: { id: string; status: Status; wearCount: number }[]) => {
      if (entries.length === 0) return;
      const byId = new Map(entries.map((e) => [e.id, e]));
      setItems((prev) => {
        const next = prev.map((it) => {
          const e = byId.get(it.id);
          return e ? { ...it, status: e.status, wearCount: e.wearCount } : it;
        });
        return next;
      });

    },
    [],
  );

  // Applies one status to a set of ids (state + storage). No toast.
  // Wear count follows the lifecycle: Clean → 0, Worn → at least 1, Laundry → unchanged.
  const applyStatusToIds = useCallback(
    (ids: string[], newStatus: Status) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const nextWear = (it: ClothingItem) =>
        newStatus === 'clean'
          ? 0
          : newStatus === 'worn'
          ? Math.max(1, it.wearCount ?? 1)
          : it.wearCount ?? 0;

      setItems((prev) => {
        const next = prev.map((it) =>
          idSet.has(it.id) ? { ...it, status: newStatus, wearCount: nextWear(it) } : it,
        );
        return next;
      });

    },
    [],
  );

  const batchSetStatusByIds = useCallback(
    (ids: string[], newStatus: Status, toastMessage?: string) => {
      if (ids.length === 0) return;

      // Snapshot each affected item's own previous status + wear count so Undo only touches them.
      const idSet = new Set(ids);
      const snapshot = items
        .filter((it) => idSet.has(it.id))
        .map((it) => ({ id: it.id, status: it.status, wearCount: it.wearCount ?? 0 }));

      applyStatusToIds(ids, newStatus);

      if (toastMessage) {
        showToast({
          message: toastMessage,
          type: 'success',
          to: toCloset(DIRTY_STATUSES.includes(newStatus) ? 'laundry' : 'clean', items.filter((it) => idSet.has(it.id))),
          action: {
            label: 'Undo',
            onPress: () => writeStatusAndWear(snapshot),
          },
        });
      }
    },
    [items, applyStatusToIds, writeStatusAndWear, showToast],
  );

  // ── 1-tap card action: Clean → Worn → In Laundry → Clean ──────────
  // Wearing a clean piece never prompts. Re-wearing a worn piece goes through
  // `wearItemAgain` (after the caller confirms), not through this cycle.
  const advanceItemStatus = useCallback(
    (id: string) => {
      const target = items.find((it) => it.id === id);
      if (!target) return;

      const prevStatus = target.status;
      const prevLastWornAt = target.lastWornAt;
      const prevWearCount = target.wearCount ?? 0;
      const nextStatus: Status =
        prevStatus === 'clean' ? 'worn' : prevStatus === 'worn' ? 'in_laundry' : 'clean';

      const nowIso = new Date().toISOString();
      updateItem(
        id,
        nextStatus === 'worn'
          ? { status: nextStatus, wearCount: 1, lastWornAt: nowIso }
          : nextStatus === 'clean'
          ? { status: nextStatus, wearCount: 0 }
          : { status: nextStatus },
      );
      const logId = nextStatus === 'worn' ? addSingleWearLog(target, nowIso) : null;

      const message =
        nextStatus === 'worn'
          ? `Wearing ${target.name} today`
          : nextStatus === 'in_laundry'
          ? `${target.name} moved to Laundry`
          : `${target.name} is clean & ready`;

      showToast({
        message,
        type: 'success',
        to: nextStatus === 'worn' ? toWearLog : toCloset(nextStatus === 'clean' ? 'clean' : 'laundry', [target]),
        action: {
          label: 'Undo',
          onPress: () => {
            updateItem(id, {
              status: prevStatus,
              wearCount: prevWearCount,
              lastWornAt: prevLastWornAt,
            });
            if (logId) removeWearLogEntry(logId);
          },
        },
      });
    },
    [items, updateItem, showToast, addSingleWearLog, removeWearLogEntry],
  );

  const wearItemAgain = useCallback(
    (id: string) => {
      const target = items.find((it) => it.id === id);
      if (!target) return;

      const prevStatus = target.status;
      const prevLastWornAt = target.lastWornAt;
      const prevWearCount = target.wearCount ?? 0;
      const nextCount = (prevStatus === 'worn' ? Math.max(1, prevWearCount) : 0) + 1;

      const nowIso = new Date().toISOString();
      updateItem(id, {
        status: 'worn',
        wearCount: nextCount,
        lastWornAt: nowIso,
      });
      const logId = addSingleWearLog(target, nowIso);

      showToast({
        message: `Wearing ${target.name} again · Worn ${nextCount}x`,
        type: 'success',
        to: toWearLog,
        action: {
          label: 'Undo',
          onPress: () => {
            updateItem(id, {
              status: prevStatus,
              wearCount: prevWearCount,
              lastWornAt: prevLastWornAt,
            });
            removeWearLogEntry(logId);
          },
        },
      });
    },
    [items, updateItem, showToast, addSingleWearLog, removeWearLogEntry],
  );

  const updateLocationNames = useCallback(async (patch: Partial<LocationNames>) => {
    const next = { ...locationNames, ...patch };
    try {
      await AppStorage.commit([[KEYS.names, JSON.stringify(next)]]);
    } catch (err) {
      if (err instanceof StaleTabError) await reloadFromOtherTab(true);
      throw err;
    }
    if (saved.current) saved.current = { ...saved.current, names: next };
    setLocationNames(next);
  }, [locationNames, reloadFromOtherTab]);

  const getLocationLabel = useCallback(
    (loc: Location): string => {
      return locationNames[loc] || LOCATION_LABELS[loc] || loc;
    },
    [locationNames],
  );

  // ── Unpack Transit Bag (with optional status update for dirty pieces) ──
  // Writes a location + status per item (state and storage).
  // `wearCount` is optional: when omitted it is reset to 0 for Clean pieces and left alone otherwise.
  const writeLocationAndStatus = useCallback(
    (entries: { id: string; location: Location; status: Status; wearCount?: number }[]) => {
      if (entries.length === 0) return;
      const byId = new Map(entries.map((e) => [e.id, e]));
      const resolveWear = (e: { status: Status; wearCount?: number }, current?: number) =>
        e.wearCount ?? (e.status === 'clean' ? 0 : current ?? 0);

      setItems((prev) => {
        const next = prev.map((it) => {
          const e = byId.get(it.id);
          return e
            ? { ...it, location: e.location, status: e.status, wearCount: resolveWear(e, it.wearCount) }
            : it;
        });
        return next;
      });

    },
    [],
  );

  const unpackTransitBag = useCallback(
    (toLocation: Location, statusAction: UnpackStatusAction = 'keep') => {
      const bagItems = items.filter((it) => it.location === 'in_transit_bag');
      if (bagItems.length === 0) return;

      const count = bagItems.length;
      const dirtyCount = bagItems.filter((i) => DIRTY_STATUSES.includes(i.status)).length;
      const cleanCount = bagItems.filter((i) => i.status === 'clean').length;

      const nextStatusOf = (it: ClothingItem): Status => {
        if (statusAction === 'clean') return 'clean';
        if (statusAction === 'in_laundry' && DIRTY_STATUSES.includes(it.status)) return 'in_laundry';
        return it.status;
      };

      const before = bagItems.map((it) => ({
        id: it.id,
        location: 'in_transit_bag' as Location,
        status: it.status,
        wearCount: it.wearCount ?? 0,
      }));
      const after = bagItems.map((it) => ({
        id: it.id,
        location: toLocation,
        status: nextStatusOf(it),
      }));

      writeLocationAndStatus(after);

      let note = '';
      if (dirtyCount > 0) {
        if (statusAction === 'clean') note = ` · ${dirtyCount} marked clean`;
        else if (statusAction === 'in_laundry') note = ` · ${dirtyCount} sent to laundry`;
        else if (cleanCount > 0) note = ` (${cleanCount} clean, ${dirtyCount} to wash)`;
      }

      showToast({
        message: `Unpacked ${count} item${count > 1 ? 's' : ''} to ${getLocationLabel(toLocation)}${note}`,
        type: 'success',
        // Not the bag they were in a moment ago
        to: toCloset('all', bagItems.map((it) => ({ ...it, location: toLocation }))),
        action: {
          label: 'Undo',
          // Restores only the unpacked items (location + their own previous status).
          onPress: () => writeLocationAndStatus(before),
        },
      });
    },
    [items, writeLocationAndStatus, showToast, getLocationLabel],
  );

  // ── Lookbook & Wear History ─────────────────────────────────────────
  const addSavedOutfit = useCallback(
    (outfit: SavedOutfit) => {
      setSavedOutfits((prev) => {
        const next = [outfit, ...prev.filter((o) => o.id !== outfit.id)];
        return next;
      });
      showToast({
        message: `Saved "${outfit.name}" to Lookbook`,
        type: 'success',
        to: toLookbook,
      });
    },
    [showToast],
  );

  const deleteSavedOutfit = useCallback(
    (id: string) => {
      const index = savedOutfits.findIndex((o) => o.id === id);
      const target = savedOutfits[index];
      setSavedOutfits((prev) => {
        const next = prev.filter((o) => o.id !== id);
        return next;
      });
      showToast({
        message: `Removed "${target?.name ?? 'outfit'}" from Lookbook`,
        type: 'info',
        to: toLookbook,
        action: target
          ? {
              label: 'Undo',
              // Put back only the removed outfit, keeping anything saved since.
              onPress: () => {
                setSavedOutfits((prev) => {
                  const next = reinsertAt(prev, target, index);
                  return next;
                });
              },
            }
          : undefined,
      });
    },
    [savedOutfits, showToast],
  );

  const logOutfitWorn = useCallback(
    (rawItemIds: string[], outfitName?: string, outfitId?: string) => {
      const itemIds = Array.from(new Set(rawItemIds));
      const nowIso = new Date().toISOString();
      const idSet = new Set(itemIds);

      // Snapshot only what this action changes, so Undo never reverts unrelated
      // edits made in the meantime (e.g. an outfit saved to the Lookbook just before).
      const itemSnapshot = new Map(
        items
          .filter((it) => idSet.has(it.id))
          .map((it) => [it.id, { status: it.status, wearCount: it.wearCount, lastWornAt: it.lastWornAt }]),
      );
      const prevOutfitLastWornAt = outfitId
        ? savedOutfits.find((o) => o.id === outfitId)?.lastWornAt ?? null
        : null;

      // Update garment lastWornAt, mark as worn and bump the wear count:
      // clean → Worn 1x, already worn → +1 (the UI confirms re-wears before calling this).
      const nextWearById = new Map<string, number>();
      items.forEach((it) => {
        if (!idSet.has(it.id)) return;
        nextWearById.set(it.id, (it.status === 'worn' ? Math.max(1, it.wearCount ?? 1) : 0) + 1);
      });

      setItems((prev) => {
        const next = prev.map((it) =>
          idSet.has(it.id)
            ? {
                ...it,
                status: 'worn' as Status,
                wearCount:
                  nextWearById.get(it.id) ??
                  (it.status === 'worn' ? Math.max(1, it.wearCount ?? 1) : 0) + 1,
                lastWornAt: nowIso,
              }
            : it,
        );
        return next;
      });

      // Update outfit lastWornAt if an outfitId was passed
      if (outfitId) {
        setSavedOutfits((prev) => {
          const next = prev.map((o) => (o.id === outfitId ? { ...o, lastWornAt: nowIso } : o));
          return next;
        });
      }

      // Add wear log entry
      const logEntry: WearLogEntry = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        outfitName,
        itemIds,
        wornAt: nowIso,
        location: currentLocation,
      };

      setWearHistory((prev) => {
        const next = [logEntry, ...prev];
        return next;
      });

      showToast({
        message: outfitName ? `Logged "${outfitName}" as worn` : 'Logged outfit as worn today',
        type: 'success',
        to: toWearLog,
        action: {
          label: 'Undo',
          onPress: () => {
            setItems((prev) => {
              const next = prev.map((it) => {
                const snap = itemSnapshot.get(it.id);
                return snap ? { ...it, ...snap } : it;
              });
              return next;
            });
            if (outfitId) {
              setSavedOutfits((prev) => {
                const next = prev.map((o) =>
                  o.id === outfitId ? { ...o, lastWornAt: prevOutfitLastWornAt } : o,
                );
                return next;
              });
            }
            setWearHistory((prev) => {
              const reverted = prev.filter((l) => l.id !== logEntry.id);
              return reverted;
            });
          },
        },
      });
    },
    [items, savedOutfits, currentLocation, showToast],
  );

  const deleteWearLog = useCallback(
    (id: string) => {
      const index = wearHistory.findIndex((l) => l.id === id);
      const target = wearHistory[index];
      setWearHistory((prev) => {
        const next = prev.filter((l) => l.id !== id);
        return next;
      });
      showToast({
        message: `Removed ${target?.outfitName || 'wear entry'} from log`,
        type: 'info',
        to: toWearLog,
        action: target
          ? {
              label: 'Undo',
              onPress: () => {
                setWearHistory((prev) => {
                  const next = reinsertAt(prev, target, index);
                  return next;
                });
              },
            }
          : undefined,
      });
    },
    [wearHistory, showToast],
  );

  const resetToSeedData = useCallback(async () => {
    await replaceRecords({
      items: MOCK_CLOTHING, outfits: sampleOutfits(), logs: [], names: locationNames, location: currentLocation as WardrobeRecords['location'],
    });
  }, [replaceRecords, locationNames, currentLocation]);

  const clearAllData = useCallback(async () => {
    await replaceRecords({
      items: [], outfits: [], logs: [], names: locationNames, location: currentLocation as WardrobeRecords['location'],
    });
  }, [replaceRecords, locationNames, currentLocation]);

  // ── Computed ──────────────────────────────────────────────────────
  const filteredItems = useMemo(() => {
    let result = items;
    if (locationFilter) {
      result = result.filter((it) => it.location === locationFilter);
    }
    if (statusFilter) {
      result = result.filter((it) => it.status === statusFilter);
    }
    if (uniformFilter) {
      result = result.filter((it) => it.isUniformWhiteTee);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          (it.brand?.toLowerCase().includes(q) ?? false) ||
          it.color.toLowerCase().includes(q) ||
          it.notes.toLowerCase().includes(q),
      );
    }
    return result;
  }, [items, locationFilter, statusFilter, uniformFilter, searchQuery]);

  const countItems = useCallback(
    (filter: { location?: Location; status?: Status; category?: Category }) => {
      return items.filter((it) => {
        if (filter.location && it.location !== filter.location) return false;
        if (filter.status && it.status !== filter.status) return false;
        if (filter.category && it.category !== filter.category) return false;
        return true;
      }).length;
    },
    [items],
  );

  // ── Backup & Restore (Local-First Tarsi Architecture) ───────────────
  const exportBackup = useCallback(async (): Promise<string> => {
    // Text that could not be read at launch, so it can still be repaired by hand.
    const damaged = await AppStorage.peek(Object.values(KEYS).map((key) => `${key}.unreadable`)).catch(() => null);
    const kept = Object.entries(damaged?.records ?? {})
      .filter((entry): entry is [string, string] => !!entry[1])
      .map(([key, value]) => [key, fillPhotosInText(value, damaged!.photos)]);
    const backupData = {
      app: 'DormDrobe',
      version: BACKUP_FORMAT,
      exportedAt: new Date().toISOString(),
      currentLocation,
      locationNames,
      items,
      savedOutfits,
      wearHistory,
      ...(kept.length ? { unreadableRecords: Object.fromEntries(kept) } : {}),
    };
    return JSON.stringify(backupData, null, 2);
  }, [currentLocation, locationNames, items, savedOutfits, wearHistory]);

  const restoreBackup = useCallback(
    async (jsonString: string) => {
      try {
        const { droppedPhotos, ...records } = readBackup(jsonString, { names: locationNames, location: currentLocation });
        await replaceRecords(records);
        return { success: true, count: records.items.length, droppedPhotos };
      } catch (err: any) {
        return { success: false, count: 0, error: err?.message || 'Could not read this backup.' };
      }
    },
    [currentLocation, locationNames, replaceRecords],
  );

  const value: WardrobeState = useMemo(
    () => ({
      items,
      currentLocation,
      closetTab,
      isWearWizardSession,
      locationFilter,
      statusFilter,
      uniformFilter,
      searchQuery,
      loading,
      loadFailed,
      savedOutfits,
      wearHistory,
      locationNames,
      setCurrentLocation,
      setClosetTab,
      setIsWearWizardSession,
      setLocationFilter,
      setStatusFilter,
      setUniformFilter,
      setSearchQuery,
      updateLocationNames,
      getLocationLabel,
      addItem,
      addItems,
      duplicateItem,
      updateItem,
      deleteItem,
      batchMoveItems,
      batchSetStatusByIds,
      advanceItemStatus,
      wearItemAgain,
      unpackTransitBag,
      addSavedOutfit,
      deleteSavedOutfit,
      logOutfitWorn,
      deleteWearLog,
      resetToSeedData,
      clearAllData,
      showToast,
      exportBackup,
      restoreBackup,
      filteredItems,
      countItems,
    }),
    [
      items,
      currentLocation,
      closetTab,
      isWearWizardSession,
      locationFilter,
      statusFilter,
      uniformFilter,
      searchQuery,
      loading,
      loadFailed,
      savedOutfits,
      wearHistory,
      locationNames,
      setCurrentLocation,
      setClosetTab,
      setIsWearWizardSession,
      setLocationFilter,
      setStatusFilter,
      setUniformFilter,
      setSearchQuery,
      updateLocationNames,
      getLocationLabel,
      addItem,
      addItems,
      duplicateItem,
      updateItem,
      deleteItem,
      batchMoveItems,
      batchSetStatusByIds,
      advanceItemStatus,
      wearItemAgain,
      unpackTransitBag,
      addSavedOutfit,
      deleteSavedOutfit,
      logOutfitWorn,
      deleteWearLog,
      resetToSeedData,
      clearAllData,
      showToast,
      exportBackup,
      restoreBackup,
      filteredItems,
      countItems,
    ],
  );

  return (
    <WardrobeContext.Provider value={value}>
      {children}
      <SonnerToast toast={toast} onDismiss={dismissToast} />
    </WardrobeContext.Provider>
  );
}

// ─── Hook ────────────────────────────────────────────────────────────
export function useWardrobe(): WardrobeState {
  const ctx = useContext(WardrobeContext);
  if (!ctx) {
    throw new Error('useWardrobe must be used inside <WardrobeProvider>');
  }
  return ctx;
}
