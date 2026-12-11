import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

/**
 * Copies a picked/captured photo into the app's permanent document folder and
 * returns the new URI.
 *
 * Why: expo-image-picker writes photos to the app *cache*, which iOS/Android may
 * clear at any time — saving that URI directly makes garment photos vanish later.
 *
 * On web, picked images are already self-contained (data: URIs), so they're
 * returned unchanged. Remote http(s) URLs and already-saved files are also left
 * alone. If copying fails for any reason, the original URI is returned so saving
 * the item never breaks.
 */
export async function persistPhoto(uri: string | null | undefined): Promise<string | null> {
  if (!uri) return null;
  if (Platform.OS === 'web') return uri;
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
