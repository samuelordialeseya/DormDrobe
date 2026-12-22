import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

/** Sharp on a 3x phone screen at the largest size the app shows a garment. */
const MAX_PHOTO_SIDE = 1200;

/**
 * Redraws a photo at a sensible size. A camera photo is often 3 to 8 MB, and every
 * photo is part of each save and backup. Redrawing also drops hidden camera details
 * such as the GPS position, which would otherwise travel inside exported backups.
 * Rejects when the browser can't open the picture (HEIC outside Safari, for example).
 */
async function shrinkPhoto(uri: string): Promise<string> {
  const img = new window.Image();
  img.src = uri;
  await img.decode();
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return uri;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let transparent = false;
  for (let i = 3; i < data.length && !transparent; i += 4) transparent = data[i] < 250;
  // JPEG has no transparency, so cut-out photos stay PNG.
  return transparent ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85);
}

/**
 * Copies a picked/captured photo into the app's permanent document folder and
 * returns the new URI.
 *
 * Why: expo-image-picker writes photos to the app *cache*, which iOS/Android may
 * clear at any time — saving that URI directly makes garment photos vanish later.
 *
 * On web, picked images are self-contained data: URIs at full camera size. They are
 * shrunk first, see `shrinkPhoto`. Remote http(s) URLs and already-saved files are also left
 * alone. If copying fails for any reason, the original URI is returned so saving
 * the item never breaks.
 */
export async function persistPhoto(uri: string | null | undefined): Promise<string | null> {
  if (!uri) return null;
  if (Platform.OS === 'web') return uri.startsWith('http') ? uri : shrinkPhoto(uri);
  if (!uri.startsWith('file://')) return uri;

  const baseDir = FileSystem.documentDirectory;
  if (!baseDir) return uri;
  const photosDir = `${baseDir}garment-photos/`;
  if (uri.startsWith(photosDir)) return uri;

  try {
    const info = await FileSystem.getInfoAsync(photosDir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(photosDir, { intermediates: true });
    }
    const ext = uri.match(/\.(jpe?g|png|webp|heic)(\?|$)/i)?.[1]?.toLowerCase() ?? 'jpg';
    const dest = `${photosDir}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.${ext}`;
    await FileSystem.copyAsync({ from: uri, to: dest });
    return dest;
  } catch (e) {
    console.warn('[DormDrobe] Could not save photo permanently, keeping cache URI', e);
    return uri;
  }
}
