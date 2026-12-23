import { ComponentRef, RefObject, useEffect } from 'react';
import { ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { prefersReducedMotion } from './useReducedMotion';

const KEY = '@dormdrobe/tab';
const TABS = ['Home', 'Closet', 'FitGen', 'Settings'];

/**
 * The tab to open on. Session storage outlives a reload or a visit to a help
 * page, but not closing the app, so a fresh launch still starts on Home.
 */
export function lastTab(): string {
  try {
    const name = sessionStorage.getItem(KEY) ?? '';
    return TABS.includes(name) ? name : 'Home';
  } catch {
    return 'Home'; // native, or storage is blocked
  }
}

export function rememberTab(name: string) {
  try {
    sessionStorage.setItem(KEY, name);
  } catch {
    // Only a convenience
  }
}

export function forgetTab() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored
  }
}

let showTab: ((name: string) => void) | null = null;

/** The tab bar registers how to switch tabs. Returns the cleanup. */
export function registerTabs(show: (name: string) => void) {
  showTab = show;
  return () => {
    if (showTab === show) showTab = null;
  };
}

/** Switches the tab under an open sheet, leaving the sheet in place. */
export function switchTab(name: string) {
  showTab?.(name);
}

/** Tapping the tab you are already on scrolls its list to the top. */
export function useScrollToTopOnTab(ref: RefObject<ComponentRef<typeof ScrollView> | null>) {
  const navigation = useNavigation<any>();
  useEffect(
    () =>
      navigation.addListener('tabPress', () => {
        if (navigation.isFocused()) {
          ref.current?.scrollTo({ y: 0, animated: !prefersReducedMotion() });
        }
      }),
    [navigation, ref],
  );
}
