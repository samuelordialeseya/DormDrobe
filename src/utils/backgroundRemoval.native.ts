import * as FileSystem from 'expo-file-system/legacy';
import type { CutoutStrength } from './cutout';

export type { CutoutStrength } from './cutout';

/** Set by CutoutHost while it is on screen. Takes a photo as a data: address, gives back a PNG one. */
type Cutter = (photo: string, strength: CutoutStrength) => Promise<string>;
let cutter: Cutter | null = null;
export const setCutter = (next: Cutter | null) => { cutter = next; };

const TYPES: Record<string, string> = { png: 'image/png', webp: 'image/webp', heic: 'image/heic' };

/** Cuts the garment out of a photo, on the device. Rejects when nothing stands out. */
export async function removeImageBackground(uri: string, strength: CutoutStrength): Promise<string> {
  if (!cutter) throw new Error('Not ready');
  let file = uri;
  if (/^https?:/.test(uri)) {
    // Sample photos in Expo Go come from the internet
    file = `${FileSystem.cacheDirectory}cutout-source`;
    await FileSystem.downloadAsync(uri, file);
  }
  const type = TYPES[uri.match(/\.(\w+)(\?|$)/)?.[1]?.toLowerCase() ?? ''] ?? 'image/jpeg';
  const photo = file.startsWith('data:')
    ? file
    : `data:${type};base64,${await FileSystem.readAsStringAsync(file, { encoding: FileSystem.EncodingType.Base64 })}`;
  const png = await cutter(photo, strength);
  const saved = `${FileSystem.cacheDirectory}cutout-${Date.now().toString(36)}.png`;
  await FileSystem.writeAsStringAsync(saved, png.slice(png.indexOf(',') + 1), { encoding: FileSystem.EncodingType.Base64 });
  return saved;
}
