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
  STATUS_LABELS,
  CATEGORY_LABELS,
  LocationNames,
  DEFAULT_LOCATION_NAMES,
  isIntimatesItem,
} from '../types/wardrobe';
import { MOCK_CLOTHING, LEGACY_SEED_VALUES } from '../utils/mockData';
import { AppStorage } from '../utils/storage';
import SonnerToast, { ToastConfig } from '../components/SonnerToast';

// ─── Storage keys ────────────────────────────────────────────────────
const STORAGE_KEY = '@dormdrobe/clothing';
const LOCATION_KEY = '@dormdrobe/current_location';
const LOCATION_NAMES_KEY = '@dormdrobe/location_names';
const OUTFITS_KEY = '@dormdrobe/saved_outfits';
const WEAR_LOGS_KEY = '@dormdrobe/wear_history';


// ─── Backup validation ───────────────────────────────────────────────
// Repairs or drops malformed entries from a backup file so one bad row
// can't crash search/filtering (which call .toLowerCase() on these fields).
const isStr = (v: unknown): v is string => typeof v === 'string';

function backupImage(id: string, uri: unknown): string | null {
  if (uri == null || uri === '') return null;
  if (isStr(uri)) {
    const sample = MOCK_CLOTHING.find(item => item.id === id);
    if (sample && (uri === sample.imageUrl || /^https:\/\/(pngimg\.com|images\.unsplash\.com)\//.test(uri))) return sample.imageUrl;
    if (/^data:image\/(png|jpe?g|webp|gif|avif|heic|heif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(uri)) return uri;
  }
  throw Error('Unsupported photo. Only embedded images or built-in samples can be restored.');
}

function sanitizeBackupItems(raw: unknown[]): { items: ClothingItem[]; skipped: number } {
  const items: ClothingItem[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  raw.forEach((r: any) => {
    if (!r || !isStr(r.id) || !r.id || seen.has(r.id) || !isStr(r.name) || !r.name.trim()) {
      skipped++;
      return;
    }
    for (const [value, labels] of [[r.category, CATEGORY_LABELS], [r.status, STATUS_LABELS], [r.location, LOCATION_LABELS]]) {
      if (!isStr(value) || !Object.prototype.hasOwnProperty.call(labels, value)) throw Error('Invalid clothing category, status or location.');
    }
    seen.add(r.id);
    const status: Status = r.status in STATUS_LABELS ? r.status : 'clean';
    items.push({
      id: r.id,
      name: r.name,
      category: r.category in CATEGORY_LABELS ? r.category : 'tops',
      color: isStr(r.color) ? r.color : 'Other',
      brand: isStr(r.brand) ? r.brand : null,
      location: r.location in LOCATION_LABELS ? r.location : 'batangas_dorm',
      status,
      wearCount: typeof r.wearCount === 'number' && r.wearCount >= 0 ? r.wearCount : status === 'worn' ? 1 : 0,
      imageUrl: backupImage(r.id, r.imageUrl),
      isUniformWhiteTee: !!r.isUniformWhiteTee,
      lastWornAt: isStr(r.lastWornAt) ? r.lastWornAt : null,
      notes: isStr(r.notes) ? r.notes : '',
      createdAt: isStr(r.createdAt) ? r.createdAt : new Date().toISOString(),
    });
  });
  return { items, skipped };
}

// ─── Undo helper ─────────────────────────────────────────────────────
// Puts a removed entry back near where it was, without disturbing anything
// that was added or changed after it was removed.
function reinsertAt<T extends { id: string }>(list: T[], entry: T, index: number): T[] {
  if (list.some((x) => x.id === entry.id)) return list;
  const at = Math.max(0, Math.min(index, list.length));
  return [...list.slice(0, at), entry, ...list.slice(at)];
}

// ─── Legacy status normalization ─────────────────────────────────────
// The UI now uses a 3-step lifecycle (Clean → Worn → In Laundry). Any stored
// `drying` rows are folded into `in_laundry` so nothing gets orphaned.
// Also keeps `wearCount` consistent with status: clean → 0, worn → at least 1.
function normalizeLegacyStatuses(list: ClothingItem[]): { items: ClothingItem[]; changed: boolean } {
  let changed = false;
  const next = list.map((it) => {
    let out = it;
    if (out.status === 'drying') {
      changed = true;
      out = { ...out, status: 'in_laundry' as Status };
    }
    if (out.status === 'clean' && (out.wearCount ?? 0) !== 0) {
      changed = true;
      out = { ...out, wearCount: 0 };
    } else if (out.status === 'worn' && (out.wearCount ?? 0) < 1) {
      changed = true;
      out = { ...out, wearCount: 1 };
    } else if (out.status === 'clean' && out.wearCount === undefined) {
      out = { ...out, wearCount: 0 };
    }
    return out;
  });
  return { items: next, changed };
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
  isPackingSession: boolean;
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
  /** Whether the initial load is still happening */
  loading: boolean;
  /** Saved lookbook outfits */
  savedOutfits: SavedOutfit[];
  /** Historical wear logs */
  wearHistory: WearLogEntry[];
  /** User-customizable nicknames for Dorm, Home, and Bag */
  locationNames: LocationNames;

  // ── Actions ──────────────────────────────────────────────────────
  setCurrentLocation: (loc: Location) => void;
  setClosetTab: (tab: ClosetSubTab) => void;
  setIsPackingSession: (active: boolean) => void;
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
  deleteItem: (id: string) => void;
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
  restoreBackup: (jsonString: string) => Promise<{ success: boolean; count: number; error?: string }>;
  /** Computed: filtered items based on current filters & search */
  filteredItems: ClothingItem[];
  /** Computed: count of items matching a query */
  countItems: (filter: {
    location?: Location;
    status?: Status;
    category?: Category;
  }) => number;
}

const WardrobeContext = createContext<WardrobeState | null>(null);

// ─── Provider ────────────────────────────────────────────────────────
export function WardrobeProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [currentLocation, setCurrentLocationState] = useState<Location>('batangas_dorm');
  const [closetTab, setClosetTab] = useState<ClosetSubTab>('all');
  const [isPackingSession, setIsPackingSession] = useState(false);
  const [isWearWizardSession, setIsWearWizardSession] = useState(false);
  const [locationNames, setLocationNames] = useState<LocationNames>(DEFAULT_LOCATION_NAMES);
  const [locationFilter, setLocationFilter] = useState<Location | null>(null);
  const [statusFilter, setStatusFilter] = useState<Status | null>(null);
  const [uniformFilter, setUniformFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [wearHistory, setWearHistory] = useState<WearLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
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

  // ── Persist helpers ────────────────────────────────────────────────
  const persist = useCallback(async (next: ClothingItem[]) => {
    try {
      await AppStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      console.warn('[DormDrobe] Failed to persist items', e);
    }
  }, []);

  const persistOutfits = useCallback(async (next: SavedOutfit[]) => {
    try {
      await AppStorage.setItem(OUTFITS_KEY, JSON.stringify(next));
    } catch (e) {
      console.warn('[DormDrobe] Failed to persist outfits', e);
    }
  }, []);

  const persistWearHistory = useCallback(async (next: WearLogEntry[]) => {
    try {
      await AppStorage.setItem(WEAR_LOGS_KEY, JSON.stringify(next));
    } catch (e) {
      console.warn('[DormDrobe] Failed to persist wear history', e);
    }
  }, []);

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
        persistWearHistory(next);
        return next;
      });
      return entry.id;
    },
    [persistWearHistory],
  );

  const removeWearLogEntry = useCallback(
    (id: string) => {
      setWearHistory((prev) => {
        const next = prev.filter((l) => l.id !== id);
        persistWearHistory(next);
        return next;
      });
    },
    [persistWearHistory],
  );

  const setCurrentLocation = useCallback(async (loc: Location) => {
    setCurrentLocationState(loc);
    try {
      await AppStorage.setItem(LOCATION_KEY, loc);
    } catch (e) {
      console.warn('[DormDrobe] Failed to persist current location', e);
    }
  }, []);

  // ── Load from on-device storage (or seed with sample data) ────────
  useEffect(() => {
    (async () => {
      try {
        // Load active location
        const storedLoc = await AppStorage.getItem(LOCATION_KEY);
        if (storedLoc === 'batangas_dorm' || storedLoc === 'calamba_home') {
          setCurrentLocationState(storedLoc);
        }

        // Load custom location names
        const storedNames = await AppStorage.getItem(LOCATION_NAMES_KEY);
        if (storedNames) {
          try {
            setLocationNames({ ...DEFAULT_LOCATION_NAMES, ...JSON.parse(storedNames) });
          } catch {}
        }

        // Load saved outfits
        const storedOutfits = await AppStorage.getItem(OUTFITS_KEY);
        if (storedOutfits) {
          try {
            const parsedOutfits: SavedOutfit[] = JSON.parse(storedOutfits);
            // Auto-repair any legacy mock-* references to real mock item IDs
            let hadRepairs = false;
            const repaired = parsedOutfits.map((o) => {
              let changed = false;
              let topId = o.topId;
              let bottomId = o.bottomId;
              let shoesId = o.shoesId;
              if (topId === 'mock-1') { topId = '1a'; changed = true; }
              if (topId === 'mock-2') { topId = '2a'; changed = true; }
              if (bottomId === 'mock-4') { bottomId = '3b'; changed = true; }
              if (bottomId === 'mock-5') { bottomId = '3a'; changed = true; }
              if (shoesId === 'mock-6') { shoesId = '5a'; changed = true; }
              if (changed) hadRepairs = true;
              return changed ? { ...o, topId, bottomId, shoesId } : o;
            });
            setSavedOutfits(repaired);
            if (hadRepairs) {
              persistOutfits(repaired);
            }
          } catch {
            setSavedOutfits([]);
          }
        } else {
          // Initial seed outfit if none exists
          const initialOutfits: SavedOutfit[] = [
            {
              id: 'outfit-seed-1',
              name: 'Monday White Tee Uniform',
              topId: '1a',
              bottomId: '3b',
              shoesId: '5a',
              tags: ['uniform', 'campus'],
              createdAt: new Date().toISOString(),
              lastWornAt: null,
            },
            {
              id: 'outfit-seed-2',
              name: 'Friday Commute Casual',
              topId: '2a',
              bottomId: '3a',
              shoesId: '5a',
              socksId: '4e_und',
              underwearId: '4a_und',
              tags: ['commute', 'weekend'],
              createdAt: new Date().toISOString(),
              lastWornAt: null,
            },
          ];
          setSavedOutfits(initialOutfits);
          persistOutfits(initialOutfits);
        }

        // Load wear history
        const storedWearLogs = await AppStorage.getItem(WEAR_LOGS_KEY);
        if (storedWearLogs) {
          try {
            setWearHistory(JSON.parse(storedWearLogs));
          } catch {
            setWearHistory([]);
          }
        }

        // Local storage / first launch
        const stored = await AppStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed: ClothingItem[] = JSON.parse(stored);
          // Auto-backfill sample images for seeded mock items that lacked images
          let hasBackfill = false;
          const updated = parsed.map((item) => {
            // Sample items whose name/photo didn't match were corrected; refresh any
            // sample item the user hasn't edited (still has the old name and photo).
            const legacy = LEGACY_SEED_VALUES[item.id];
            if (legacy && item.name === legacy.name && item.imageUrl === legacy.imageUrl) {
              const fresh = MOCK_CLOTHING.find((m) => m.id === item.id);
              if (fresh) {
                hasBackfill = true;
                return { ...item, name: fresh.name, color: fresh.color, imageUrl: fresh.imageUrl };
              }
            }
            if (isIntimatesItem(item) && item.imageUrl?.startsWith('http')) {
              hasBackfill = true;
              return { ...item, imageUrl: null };
            }
            const mockMatch = MOCK_CLOTHING.find(
              (m) => m.id === item.id || m.name.toLowerCase() === item.name.toLowerCase()
            );
            if (mockMatch?.imageUrl && (!item.imageUrl || /^https?:/.test(item.imageUrl) && mockMatch.imageUrl.startsWith('/'))) {
              hasBackfill = true;
              return { ...item, imageUrl: mockMatch.imageUrl };
            }
            return item;
          });

          const { items: normalized, changed: hadDrying } = normalizeLegacyStatuses(updated);
          setItems(normalized);
          if (hasBackfill || hadDrying) {
            await persist(normalized);
          }
        } else {
          setItems(MOCK_CLOTHING);
          await persist(MOCK_CLOTHING);
        }
      } catch (err) {
        console.warn('[DormDrobe] Load error:', err);
        if (typeof window !== 'undefined' && typeof document !== 'undefined') {
          window.dispatchEvent(new Event('dormdrobe:load-error'));
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [persist, persistOutfits]);

  // ── CRUD ──────────────────────────────────────────────────────────
  const addItem = useCallback(
    (item: ClothingItem) => {
      setItems((prev) => {
        const next = [item, ...prev];
        persist(next);
        return next;
      });

    },
    [persist],
  );

  const addItems = useCallback(
    (newItems: ClothingItem[]) => {
      if (newItems.length === 0) return;
      setItems((prev) => {
        const next = [...newItems, ...prev];
        persist(next);
        return next;
      });


      showToast({
        message: `Added ${newItems.length} items to wardrobe`,
        type: 'success',
        action: {
          label: 'Undo',
          onPress: () => {
            const addedIds = new Set(newItems.map((i) => i.id));
            setItems((prev) => {
              const next = prev.filter((i) => !addedIds.has(i.id));
              persist(next);
              return next;
            });
          },
        },
      });
    },
    [persist, showToast],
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
        persist(next);
        return next;
      });


      showToast({
        message: `Duplicated as "${newName}"`,
        type: 'success',
        action: {
          label: 'Undo',
          onPress: () => {
            setItems((prev) => {
              const next = prev.filter((it) => it.id !== duplicate.id);
              persist(next);
              return next;
            });
          },
        },
      });
    },
    [items, persist, showToast],
  );

  const updateItem = useCallback(
    (id: string, patch: Partial<ClothingItem>) => {
      setItems((prev) => {
        const next = prev.map((it) =>
          it.id === id ? { ...it, ...patch } : it,
        );
        persist(next);
        return next;
      });

    },
    [persist],
  );

  const deleteItem = useCallback(
    (id: string) => {
      setItems((prev) => {
        const next = prev.filter((it) => it.id !== id);
        persist(next);
        return next;
      });

      // Safely update saved outfits referencing this item
      setSavedOutfits((prev) => {
        // Clear the deleted piece from every slot it occupies (not just the first match)
        const next = prev.map((o) => ({
          ...o,
          topId: o.topId === id ? '' : o.topId,
          bottomId: o.bottomId === id ? '' : o.bottomId,
          outerwearId: o.outerwearId === id ? null : o.outerwearId,
          shoesId: o.shoesId === id ? null : o.shoesId,
          accessoriesId: o.accessoriesId === id ? null : o.accessoriesId,
          socksId: o.socksId === id ? null : o.socksId,
          underwearId: o.underwearId === id ? null : o.underwearId,
        }));
        persistOutfits(next);
        return next;
      });

    },
    [persist, persistOutfits],
  );

  // ── Batch ops ─────────────────────────────────────────────────────
  const batchMoveItems = useCallback(
    (ids: string[], to: Location) => {
      setItems((prev) => {
        const idSet = new Set(ids);
        const next = prev.map((it) =>
          idSet.has(it.id) ? { ...it, location: to } : it,
        );
        persist(next);
        return next;
      });

    },
    [persist],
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
        persist(next);
        return next;
      });

    },
    [persist],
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
        persist(next);
        return next;
      });

    },
    [persist],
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
    await AppStorage.setItem(LOCATION_NAMES_KEY, JSON.stringify(next));
    setLocationNames(next);
  }, [locationNames]);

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
        persist(next);
        return next;
      });

    },
    [persist],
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
        persistOutfits(next);
        return next;
      });
      showToast({
        message: `Saved "${outfit.name}" to Lookbook`,
        type: 'success',
      });
    },
    [persistOutfits, showToast],
  );

  const deleteSavedOutfit = useCallback(
    (id: string) => {
      const index = savedOutfits.findIndex((o) => o.id === id);
      const target = savedOutfits[index];
      setSavedOutfits((prev) => {
        const next = prev.filter((o) => o.id !== id);
        persistOutfits(next);
        return next;
      });
      showToast({
        message: `Removed "${target?.name ?? 'outfit'}" from Lookbook`,
        type: 'info',
        action: target
          ? {
              label: 'Undo',
              // Put back only the removed outfit, keeping anything saved since.
              onPress: () => {
                setSavedOutfits((prev) => {
                  const next = reinsertAt(prev, target, index);
                  persistOutfits(next);
                  return next;
                });
              },
            }
          : undefined,
      });
    },
    [savedOutfits, persistOutfits, showToast],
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
        persist(next);
        return next;
      });

      // Update outfit lastWornAt if an outfitId was passed
      if (outfitId) {
        setSavedOutfits((prev) => {
          const next = prev.map((o) => (o.id === outfitId ? { ...o, lastWornAt: nowIso } : o));
          persistOutfits(next);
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
        persistWearHistory(next);
        return next;
      });

      showToast({
        message: outfitName ? `Logged "${outfitName}" as worn` : 'Logged outfit as worn today',
        type: 'success',
        action: {
          label: 'Undo',
          onPress: () => {
            setItems((prev) => {
              const next = prev.map((it) => {
                const snap = itemSnapshot.get(it.id);
                return snap ? { ...it, ...snap } : it;
              });
              persist(next);
              return next;
            });
            if (outfitId) {
              setSavedOutfits((prev) => {
                const next = prev.map((o) =>
                  o.id === outfitId ? { ...o, lastWornAt: prevOutfitLastWornAt } : o,
                );
                persistOutfits(next);
                return next;
              });
            }
            setWearHistory((prev) => {
              const reverted = prev.filter((l) => l.id !== logEntry.id);
              persistWearHistory(reverted);
              return reverted;
            });
          },
        },
      });
    },
    [items, savedOutfits, currentLocation, persist, persistOutfits, persistWearHistory, showToast],
  );

  const deleteWearLog = useCallback(
    (id: string) => {
      const index = wearHistory.findIndex((l) => l.id === id);
      const target = wearHistory[index];
      setWearHistory((prev) => {
        const next = prev.filter((l) => l.id !== id);
        persistWearHistory(next);
        return next;
      });
      showToast({
        message: `Removed ${target?.outfitName || 'wear entry'} from log`,
        type: 'info',
        action: target
          ? {
              label: 'Undo',
              onPress: () => {
                setWearHistory((prev) => {
                  const next = reinsertAt(prev, target, index);
                  persistWearHistory(next);
                  return next;
                });
              },
            }
          : undefined,
      });
    },
    [wearHistory, persistWearHistory, showToast],
  );

  const resetToSeedData = useCallback(async () => {
    const seedOutfits: SavedOutfit[] = [
      {
        id: 'outfit-seed-1',
        name: 'Monday White Tee Uniform',
        topId: '1a',
        bottomId: '3b',
        shoesId: '5a',
        tags: ['uniform', 'campus'],
        createdAt: new Date().toISOString(),
        lastWornAt: null,
      },
      {
        id: 'outfit-seed-2',
        name: 'Friday Commute Casual',
        topId: '2a',
        bottomId: '3a',
        shoesId: '5a',
        socksId: '4e_und',
        underwearId: '4a_und',
        tags: ['commute', 'weekend'],
        createdAt: new Date().toISOString(),
        lastWornAt: null,
      },
    ];

    await AppStorage.commit([
      [STORAGE_KEY, JSON.stringify(MOCK_CLOTHING)],
      [OUTFITS_KEY, JSON.stringify(seedOutfits)],
      [WEAR_LOGS_KEY, '[]'],
    ]);
    setItems(MOCK_CLOTHING);
    setSavedOutfits(seedOutfits);
    setWearHistory([]);

    showToast({
      message: 'Reset wardrobe to default starter seed items',
      type: 'success',
    });
  }, [persist, persistOutfits, persistWearHistory, showToast]);

  const clearAllData = useCallback(async () => {
    await AppStorage.commit([
      [STORAGE_KEY, JSON.stringify([])],
      [OUTFITS_KEY, JSON.stringify([])],
      [WEAR_LOGS_KEY, '[]'],
    ]);
    setItems([]);
    setSavedOutfits([]);
    setWearHistory([]);

    showToast({
      message: 'Cleared all items — started with empty wardrobe',
      type: 'info',
    });
  }, [persist, persistOutfits, persistWearHistory, showToast]);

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
    const backupData = {
      app: 'DormDrobe',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      currentLocation,
      locationNames,
      items,
      savedOutfits,
      wearHistory,
    };
    return JSON.stringify(backupData, null, 2);
  }, [currentLocation, locationNames, items, savedOutfits, wearHistory]);

  const restoreBackup = useCallback(
    async (jsonString: string): Promise<{ success: boolean; count: number; error?: string }> => {
      try {
        const data = JSON.parse(jsonString);
        if (!data || !Array.isArray(data.items) || (data.app != null && data.app !== 'DormDrobe') ||
            (data.version != null && data.version !== '1.0.0') || (!data.items.length && data.app !== 'DormDrobe')) {
          throw Error('Unrecognized DormDrobe backup.');
        }
        const {items: restoredItems, skipped} = sanitizeBackupItems(data.items);
        if (skipped || restoredItems.some(item => !Number.isFinite(Date.parse(item.createdAt)) ||
            (item.lastWornAt != null && !Number.isFinite(Date.parse(item.lastWornAt))))) throw Error('Invalid or duplicate clothing entries.');
        const outfits: SavedOutfit[] = data.savedOutfits === undefined ? [] : data.savedOutfits;
        const logs: WearLogEntry[] = data.wearHistory === undefined ? [] : data.wearHistory;
        const validList = (list: {id:string}[]) => Array.isArray(list) &&
          list.every(x => x && isStr(x.id) && x.id) && new Set(list.map(x=>x.id)).size === list.length;
        const validDate = (x: unknown) => isStr(x) && Number.isFinite(Date.parse(x));
        if (!validList(outfits) || !validList(logs)) throw Error('Invalid outfits or history.');
        const ids = new Set(restoredItems.map(item => item.id));
        for (const outfit of outfits) {
          if (!isStr(outfit.name) || !validDate(outfit.createdAt) ||
              (outfit.lastWornAt != null && !validDate(outfit.lastWornAt)) ||
              !Array.isArray(outfit.tags) || !outfit.tags.every(isStr)) throw Error('Invalid outfit.');
          // Deleted clothes may still be referenced in older backups.
          for (const key of ['topId','bottomId','shoesId','outerwearId','accessoriesId','socksId','underwearId'] as const) {
            const ref = outfit[key];
            if (ref != null && !isStr(ref)) throw Error('Invalid outfit reference.');
            if (!ref || !ids.has(ref)) outfit[key] = '';
          }
        }
        for (const log of logs) {
          if (!validDate(log.wornAt) || !Array.isArray(log.itemIds) || !log.itemIds.every(isStr) ||
              (log.outfitName != null && !isStr(log.outfitName)) ||
              !Object.prototype.hasOwnProperty.call(LOCATION_LABELS, log.location)) throw Error('Invalid wear history.');
        }
        const loc = data.currentLocation ?? currentLocation;
        if (loc !== 'batangas_dorm' && loc !== 'calamba_home') throw Error('Invalid location.');
        const names = {...locationNames};
        if (data.locationNames !== undefined) {
          for (const k of Object.keys(names) as (keyof LocationNames)[]) {
            const name = data.locationNames?.[k];
            if (!isStr(name) || !name.trim()) throw Error('Invalid location names.');
            names[k] = name.trim();
          }
        }
        await AppStorage.commit([
          [STORAGE_KEY,JSON.stringify(restoredItems)], [OUTFITS_KEY,JSON.stringify(outfits)],
          [WEAR_LOGS_KEY,JSON.stringify(logs)], [LOCATION_KEY,loc], [LOCATION_NAMES_KEY,JSON.stringify(names)],
        ]);
        setItems(restoredItems);
        setSavedOutfits(outfits);
        setWearHistory(logs);
        setCurrentLocationState(loc);
        setLocationNames(names);

        return { success: true, count: restoredItems.length };
      } catch (err: any) {
        return {
          success: false,
          count: 0,
          error: err?.message || 'Could not parse JSON backup file.',
        };
      }
    },
    [currentLocation, locationNames],
  );

  const value: WardrobeState = useMemo(
    () => ({
      items,
      currentLocation,
      closetTab,
      isPackingSession,
      isWearWizardSession,
      locationFilter,
      statusFilter,
      uniformFilter,
      searchQuery,
      loading,
      savedOutfits,
      wearHistory,
      locationNames,
      setCurrentLocation,
      setClosetTab,
      setIsPackingSession,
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
      isPackingSession,
      isWearWizardSession,
      locationFilter,
      statusFilter,
      uniformFilter,
      searchQuery,
      loading,
      savedOutfits,
      wearHistory,
      locationNames,
      setCurrentLocation,
      setClosetTab,
      setIsPackingSession,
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
