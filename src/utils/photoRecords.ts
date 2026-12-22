import { ClothingItem } from '../types/wardrobe';

// On the web a photo is a long data: address. Kept inside the clothing list, every
// tap rewrote every photo. Instead the list stores a short reference ("photo:abc")
// and storage.ts keeps each photo in a record of its own. Everywhere else in the app,
// including backups, an item's imageUrl is still the photo itself.

/** Photos by reference. A reference is never reused, so its photo never changes. */
export type Photos = Map<string, string>;

const REFERENCE = 'photo:';
const newReference = () => REFERENCE + Date.now().toString(36) + Math.random().toString(36).slice(2);

/** References of the photos in use, so an unchanged photo isn't written again. */
let known = new Map<string, string>();

/** The clothing list as stored, with the photos it refers to. Equal photos share one. */
export function splitPhotos(items: ClothingItem[]): { items: ClothingItem[]; photos: Photos } {
  const photos: Photos = new Map();
  const inUse = new Map<string, string>();
  const stored = items.map((item) => {
    const photo = item.imageUrl;
    if (!photo?.startsWith('data:')) return item;
    const reference = inUse.get(photo) ?? known.get(photo) ?? newReference();
    inUse.set(photo, reference);
    photos.set(reference, photo);
    return { ...item, imageUrl: reference };
  });
  known = inUse;
  return { items: stored, photos };
}

/** Puts photos back into a list read from storage. */
export function fillPhotos(items: ClothingItem[], photos: Photos): { items: ClothingItem[]; missing: number } {
  let missing = 0;
  known = new Map([...photos].map(([reference, photo]) => [photo, reference]));
  const filled = items.map((item) => {
    if (!item.imageUrl?.startsWith(REFERENCE)) return item;
    const photo = photos.get(item.imageUrl);
    if (!photo) missing++;
    return { ...item, imageUrl: photo ?? null };
  });
  return { items: filled, missing };
}

/** Puts photos back into the text of a list, even when that text is damaged. */
export function fillPhotosInText(text: string, photos: Photos): string {
  return text.replace(/"imageUrl":"(photo:[a-z0-9]+)"/g, (whole, reference) =>
    photos.has(reference) ? `"imageUrl":"${photos.get(reference)}"` : whole);
}
