export const TAB_BAR_HEIGHT = 66;

/** The space under the floating tab bar, given the phone's own bottom inset. */
export function tabBarBottom(inset: number) {
  // Android's three buttons need all of their space; an iPhone's thin home line doesn't
  return inset > 40 ? inset + 6 : Math.max(inset - 8, 10);
}

/** How far the tab bar's top edge is from the bottom of the screen. */
export const tabBarTop = (inset: number) => tabBarBottom(inset) + TAB_BAR_HEIGHT;
