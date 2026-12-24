import {
  ClothingItem,
  LocationNames,
  SavedOutfit,
  Status,
  WearLogEntry,
  CATEGORY_LABELS,
  DEFAULT_LOCATION_NAMES,
  LOCATION_LABELS,
  STATUS_LABELS,
  isIntimatesItem,
} from '../types/wardrobe';
import { fillPhotos, type Photos } from './photoRecords';
import { DRAWN_SAMPLES, drawnSampleImage, LEGACY_SEED_VALUES, MOCK_CLOTHING, SAMPLE_ID_BY_PHOTO_URL, sampleOutfits, samplePhotoFor } from './mockData';

// Turns stored or imported JSON into safe records. Nothing here reads or writes storage.

export const KEYS = {
  items: '@dormdrobe/clothing',
  location: '@dormdrobe/current_location',
  names: '@dormdrobe/location_names',
  outfits: '@dormdrobe/saved_outfits',
  logs: '@dormdrobe/wear_history',
} as const;

type HomeLocation = 'batangas_dorm' | 'calamba_home';

export interface WardrobeRecords {
  items: ClothingItem[];
  outfits: SavedOutfit[];
  logs: WearLogEntry[];
  names: LocationNames;
  location: HomeLocation;
}

const OUTFIT_SLOTS = ['topId', 'bottomId', 'shoesId', 'outerwearId', 'accessoriesId', 'socksId', 'underwearId'] as const;
const LEGACY_OUTFIT_IDS: Record<string, string> = {
  'mock-1': '1a', 'mock-2': '2a', 'mock-4': '3b', 'mock-5': '3a', 'mock-6': '5a',
};

const isStr = (v: unknown): v is string => typeof v === 'string';
const isDate = (v: unknown): v is string => isStr(v) && Number.isFinite(Date.parse(v));
const isHome = (v: unknown): v is HomeLocation => v === 'batangas_dorm' || v === 'calamba_home';
const has = (labels: object, v: unknown): boolean => isStr(v) && Object.prototype.hasOwnProperty.call(labels, v);

/**
 * Gives repeated ids a new one. Earlier versions could store a piece twice when
 * Undo was double-tapped, and dropping either copy could lose an edit.
 */
function uniqueIds<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    let id = row.id;
    for (let n = 2; seen.has(id); n++) id = `${row.id}-${n}`;
    seen.add(id);
    return id === row.id ? row : { ...row, id };
  });
}

// ─── Clothing ────────────────────────────────────────────────────────

/** The bundled picture for a sample item, or for a copy of one, that still uses its old web photo. */
function bundledPhoto(id: string, uri: string): string | null | undefined {
  const current = samplePhotoFor(id, uri);
  if (current) return current;
  if (/^https:\/\/(pngimg\.com|images\.unsplash\.com)\//.test(uri)) {
    // Sample underwear once had web photos; it shows a badge now.
    if (MOCK_CLOTHING.some((m) => m.id === id && !m.imageUrl)) return null;
    const drawing = drawnSampleImage(id);
    if (drawing) return drawing;
  }
  return drawnSampleImage(SAMPLE_ID_BY_PHOTO_URL[uri]);
}

/** Fills in anything missing so one odd row can't crash search or filtering. */
function completeItem(r: any): ClothingItem {
  // `drying` was folded into `in_laundry`; wearCount follows status: clean is 0, worn at least 1.
  const status: Status = r.status === 'drying' ? 'in_laundry' : has(STATUS_LABELS, r.status) ? r.status : 'clean';
  const worn = Number.isFinite(r.wearCount) && r.wearCount > 0 ? r.wearCount : 0;
  return {
    id: r.id,
    name: r.name,
    category: has(CATEGORY_LABELS, r.category) ? r.category : 'tops',
    color: isStr(r.color) ? r.color : 'Other',
    brand: isStr(r.brand) ? r.brand : null,
    location: has(LOCATION_LABELS, r.location) ? r.location : 'batangas_dorm',
    status,
    wearCount: status === 'clean' ? 0 : status === 'worn' ? Math.max(1, worn) : worn,
    imageUrl: isStr(r.imageUrl) && r.imageUrl ? r.imageUrl : null,
    isUniformWhiteTee: !!r.isUniformWhiteTee,
    lastWornAt: isDate(r.lastWornAt) ? r.lastWornAt : null,
    notes: isStr(r.notes) ? r.notes : '',
    createdAt: isDate(r.createdAt) ? r.createdAt : new Date().toISOString(),
  };
}

const isLegacySample = (item: { id: string; name: string; imageUrl?: unknown }) => {
  const legacy = LEGACY_SEED_VALUES[item.id];
  return !!legacy && item.name === legacy.name && item.imageUrl === legacy.imageUrl;
};

/** Moves untouched sample items and old web photos to the current, bundled versions. */
function updateSamples(item: ClothingItem): ClothingItem {
  const sample = MOCK_CLOTHING.find((m) => m.id === item.id);
  const drawn = DRAWN_SAMPLES[item.id];
  if (drawn && isLegacySample(item)) {
    return photographed({ ...item, name: drawn.name, color: drawn.color, imageUrl: drawnSampleImage(item.id)! });
  }
  if (isIntimatesItem(item) && item.imageUrl?.startsWith('http')) return { ...item, imageUrl: null };
  // Match by id only. Matching by name would put a sample photo on the user's own clothes.
  if (!item.imageUrl) {
    const image = item.name === sample?.name ? sample.imageUrl : drawnSampleImage(item.id);
    return image ? photographed({ ...item, imageUrl: image }) : item;
  }
  const bundled = item.imageUrl.startsWith('http') ? bundledPhoto(item.id, item.imageUrl) : undefined;
  return photographed(bundled ? { ...item, imageUrl: bundled } : item);
}

/** Swaps a sample's drawing for its photo, unless the user changed what the piece is. */
function photographed(item: ClothingItem): ClothingItem {
  const sample = MOCK_CLOTHING.find((m) => m.id === item.id);
  const drawn = DRAWN_SAMPLES[item.id];
  if (!sample || !drawn || item.imageUrl !== drawnSampleImage(item.id) || item.name !== drawn.name || item.color !== drawn.color) return item;
  const untouched = item.brand === drawn.brand && item.notes === drawn.notes;
  if (untouched) {
    return { ...item, name: sample.name, color: sample.color, brand: sample.brand, notes: sample.notes, imageUrl: sample.imageUrl };
  }
  // With the user's own brand or note, only a photo of the same garment fits.
  return sample.name === drawn.name ? { ...item, imageUrl: sample.imageUrl } : item;
}

// ─── Reading what is stored on this device ───────────────────────────

export interface LoadedWardrobe extends WardrobeRecords {
  /** An older version stored photos inside the clothing list. */
  hasPhotosInList: boolean;
  /** Records that were repaired, migrated or seeded and should be saved. */
  changed: (keyof typeof KEYS)[];
  /** Keys whose stored text could not be fully understood. */
  unreadable: (keyof typeof KEYS)[];
}

/** Never throws: an unreadable record comes back empty and is listed in `unreadable`. */
export function readStored(raw: Record<string, string | null | undefined>, photos: Photos): LoadedWardrobe {
  const changed: (keyof typeof KEYS)[] = [];
  const unreadable: (keyof typeof KEYS)[] = [];

  function list<T>(name: 'items' | 'outfits' | 'logs', seed: () => T[], valid: (row: any) => boolean, fix: (row: any) => T): T[] {
    const text = raw[KEYS[name]];
    let result: T[];
    if (text == null) {
      result = seed();
    } else {
      let rows: unknown;
      try { rows = JSON.parse(text); } catch { /* reported below */ }
      const usable = Array.isArray(rows) ? rows.filter((row) => row && isStr(row.id) && row.id && valid(row)) : [];
      if (!Array.isArray(rows) || usable.length !== rows.length) unreadable.push(name);
      result = uniqueIds(usable).map(fix);
    }
    if (JSON.stringify(result) !== text) changed.push(name);
    return result;
  }

  const listed = list('items', () => MOCK_CLOTHING, (r) => isStr(r.name), (r) => updateSamples(completeItem(r)));
  const hasPhotosInList = listed.some((item) => item.imageUrl?.startsWith('data:'));
  const { items, missing } = fillPhotos(listed, photos);
  if (missing) {
    // Should never happen. Treated as damage so the user is told and the original is kept.
    if (!unreadable.includes('items')) unreadable.push('items');
    if (!changed.includes('items')) changed.push('items');
  }
  const outfits = list<SavedOutfit>('outfits', sampleOutfits, (r) => isStr(r.name), (r) => {
    const outfit = { ...r, tags: Array.isArray(r.tags) ? r.tags.filter(isStr) : [] };
    for (const slot of OUTFIT_SLOTS) {
      if (outfit[slot] in LEGACY_OUTFIT_IDS) outfit[slot] = LEGACY_OUTFIT_IDS[outfit[slot]];
    }
    return outfit;
  });
  const logs = list<WearLogEntry>('logs', () => [], (r) => isDate(r.wornAt) && Array.isArray(r.itemIds), (r) => r);

  const names = { ...DEFAULT_LOCATION_NAMES };
  if (raw[KEYS.names]) {
    try {
      const stored = JSON.parse(raw[KEYS.names]!);
      for (const key of Object.keys(names) as (keyof LocationNames)[]) {
        if (isStr(stored[key]) && stored[key].trim()) names[key] = stored[key];
      }
    } catch {
      unreadable.push('names');
      changed.push('names');
    }
  }
  const location = raw[KEYS.location];
  return { items, outfits, logs, names, location: isHome(location) ? location : 'batangas_dorm', changed, unreadable, hasPhotosInList };
}

/**
 * Adds clothes, outfits and wears saved while the main storage was unavailable.
 * Sample data is skipped, and anything already in the main wardrobe wins.
 */
export function mergeStranded(main: WardrobeRecords, stranded: WardrobeRecords): { merged: WardrobeRecords; added: number } {
  const sampleIds = new Set([...MOCK_CLOTHING, ...sampleOutfits()].map((s) => s.id));
  const extra = <T extends { id: string }>(ours: T[], theirs: T[]) => {
    const known = new Set(ours.map((x) => x.id));
    return theirs.filter((x) => !known.has(x.id) && !sampleIds.has(x.id));
  };
  const items = extra(main.items, stranded.items);
  const outfits = extra(main.outfits, stranded.outfits);
  const logs = extra(main.logs, stranded.logs);
  return {
    added: items.length + outfits.length + logs.length,
    merged: {
      ...main,
      items: [...items, ...main.items],
      outfits: [...outfits, ...main.outfits],
      logs: [...logs, ...main.logs].sort((a, b) => Date.parse(b.wornAt) - Date.parse(a.wornAt)),
    },
  };
}

// ─── Backups ─────────────────────────────────────────────────────────

const EMBEDDED_PHOTO = /^data:image\/(png|jpe?g|webp|gif|avif|heic|heif);base64,[A-Za-z0-9+/]+={0,2}$/i;

function backupPhoto(id: string, uri: unknown): { photo: string | null; dropped: boolean } {
  if (uri == null || uri === '') return { photo: null, dropped: false };
  if (isStr(uri)) {
    const bundledNow = MOCK_CLOTHING.some((m) => m.imageUrl === uri) || Object.keys(DRAWN_SAMPLES).some((k) => drawnSampleImage(k) === uri);
    if (EMBEDDED_PHOTO.test(uri) || bundledNow) return { photo: uri, dropped: false };
    const bundled = bundledPhoto(id, uri);
    if (bundled !== undefined) return { photo: bundled, dropped: false };
  }
  // Web addresses would contact another server, and file paths only exist on the old phone.
  return { photo: null, dropped: true };
}

/** Changes only when older files stop being readable; it is not the app's version. */
export const BACKUP_FORMAT = '1.0.0';

/**
 * Checks a backup file completely before anything is replaced. Throws a message for
 * the user when the file is damaged. Photos that can't be kept are counted instead,
 * so one of them never costs the user the whole wardrobe.
 */
export function readBackup(text: string, current: { names: LocationNames; location: string }): WardrobeRecords & { droppedPhotos: number } {
  let data: any;
  try { data = JSON.parse(text); } catch { throw Error('This file is damaged or is not a DormDrobe backup.'); }
  if (!data || !Array.isArray(data.items) || (data.app != null && data.app !== 'DormDrobe') ||
      (!data.items.length && data.app !== 'DormDrobe')) {
    throw Error('This is not a DormDrobe backup.');
  }
  if (data.version != null && data.version !== BACKUP_FORMAT) {
    throw Error('This backup was made by a different version of DormDrobe. Update the app and try again.');
  }

  const rows = (value: unknown, label: string): any[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every((x) => x && isStr(x.id) && x.id)) throw Error(`Invalid ${label}.`);
    return uniqueIds(value);
  };

  let droppedPhotos = 0;
  const items = rows(data.items, 'clothing entries').map((r) => {
    if (!isStr(r.name) || !r.name.trim()) throw Error('Invalid clothing name.');
    if (!has(CATEGORY_LABELS, r.category) || !has(STATUS_LABELS, r.status) || !has(LOCATION_LABELS, r.location)) {
      throw Error('Invalid clothing category, status or location.');
    }
    if ((r.createdAt != null && !isDate(r.createdAt)) || (r.lastWornAt != null && !isDate(r.lastWornAt))) {
      throw Error('Invalid clothing date.');
    }
    // updateSamples needs the old address to recognize an early sample, and then replaces it.
    const { photo, dropped } = isLegacySample(r) ? { photo: r.imageUrl, dropped: false } : backupPhoto(r.id, r.imageUrl);
    if (dropped) droppedPhotos++;
    return updateSamples(completeItem({ ...r, imageUrl: photo }));
  });

  const ids = new Set(items.map((item) => item.id));
  const outfits: SavedOutfit[] = rows(data.savedOutfits, 'outfits').map((r) => {
    if (!isStr(r.name) || !isDate(r.createdAt) || (r.lastWornAt != null && !isDate(r.lastWornAt)) ||
        !Array.isArray(r.tags) || !r.tags.every(isStr)) throw Error('Invalid outfit.');
    const outfit = { ...r };
    for (const slot of OUTFIT_SLOTS) {
      if (r[slot] != null && !isStr(r[slot])) throw Error('Invalid outfit reference.');
      // Deleted clothes may still be referenced in older backups.
      if (!r[slot] || !ids.has(r[slot])) outfit[slot] = '';
    }
    return outfit;
  });
  const logs: WearLogEntry[] = rows(data.wearHistory, 'wear history').map((r) => {
    if (!isDate(r.wornAt) || !Array.isArray(r.itemIds) || !r.itemIds.every(isStr) ||
        (r.outfitName != null && !isStr(r.outfitName)) || !has(LOCATION_LABELS, r.location)) throw Error('Invalid wear history.');
    return r;
  });

  const location = data.currentLocation ?? current.location;
  if (!isHome(location)) throw Error('Invalid location.');
  const names = { ...current.names };
  if (data.locationNames !== undefined) {
    for (const key of Object.keys(names) as (keyof LocationNames)[]) {
      const name = data.locationNames?.[key];
      if (!isStr(name) || !name.trim()) throw Error('Invalid location names.');
      names[key] = name.trim();
    }
  }
  return { items, outfits, logs, names, location, droppedPhotos };
}

/** The stored form of all records, or only the named ones. */
export function toEntries(records: WardrobeRecords, names = Object.keys(KEYS) as (keyof WardrobeRecords)[]): [string, string][] {
  return names.map((name) => [KEYS[name], name === 'location' ? records.location : JSON.stringify(records[name])]);
}
