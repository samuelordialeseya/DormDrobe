import type { ClosetSubTab, ClothingItem } from '../types/wardrobe';

/** What Closet should show: one piece, or a tab with these pieces in it. */
export interface ClosetReveal {
  itemId?: string;
  zone?: ClosetSubTab;
  ids?: string[];
}

export type OutfitsSection = 'lookbook' | 'wear_log';

/** Where tapping a message leads. */
export interface Destination {
  /** Said under the message, e.g. "View Wear Log" */
  label: string;
  tab: 'Closet' | 'FitGen' | 'Settings';
  params?: { reveal: ClosetReveal } | { section: OutfitsSection };
}

export const toWearLog: Destination = { label: 'View Wear Log', tab: 'FitGen', params: { section: 'wear_log' } };
export const toLookbook: Destination = { label: 'View Lookbook', tab: 'FitGen', params: { section: 'lookbook' } };
export const toSettings: Destination = { label: 'Open Settings', tab: 'Settings' };

/** Opens the piece's own card. */
export const toPiece = (itemId: string): Destination => ({
  label: 'View piece',
  tab: 'Closet',
  params: { reveal: { itemId } },
});

const ZONE_LABELS: Record<ClosetSubTab, string> = {
  all: 'View in Closet',
  clean: 'View clean clothes',
  laundry: 'View laundry',
  bag: 'View bag',
};

/** Opens the Closet tab these pieces are in. Clean and Laundry leave out what is in the bag. */
export function toCloset(zone: ClosetSubTab = 'all', pieces: ClothingItem[] = []): Destination {
  const packed = pieces.length > 0 && pieces.every((it) => it.location === 'in_transit_bag');
  const shown = packed ? 'bag' : zone;
  return {
    label: ZONE_LABELS[shown],
    tab: 'Closet',
    params: { reveal: { zone: shown, ids: pieces.map((it) => it.id) } },
  };
}
