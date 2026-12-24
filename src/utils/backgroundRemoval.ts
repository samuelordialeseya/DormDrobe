import { cutOutPhoto, CutoutStrength } from './cutout';

export type { CutoutStrength } from './cutout';

/** Cuts the garment out of a photo, on the device. Rejects when nothing stands out. */
export async function removeImageBackground(uri: string, strength: CutoutStrength): Promise<string> {
  // It keeps the page busy for a moment, so let the button show that first
  await new Promise((done) => setTimeout(done, 50));
  return cutOutPhoto(uri, strength);
}
