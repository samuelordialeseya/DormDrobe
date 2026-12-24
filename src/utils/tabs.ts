import { ComponentRef, RefObject, useEffect, useSyncExternalStore } from 'react';
import { ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { prefersReducedMotion } from './useReducedMotion';
import type { Destination } from './destinations';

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
  current = name;
  announce();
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

let showTab: ((name: string, params?: object) => void) | null = null;
let current = '';
let openTasks = 0;
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The tab bar registers how to switch tabs. Returns the cleanup. */
export function registerTabs(show: (name: string, params?: object) => void) {
  showTab = show;
  return () => {
    if (showTab === show) showTab = null;
  };
}

/** Switches the tab under an open sheet, leaving the sheet in place. */
export function switchTab(name: string, params?: object) {
  showTab?.(name, params);
}

/** Marks a full-screen task (Add Item, Pack Bag, Guided Fit) that a message must not lead away from. */
export function useTaskOpen(open: boolean) {
  useEffect(() => {
    if (!open) return;
    openTasks++;
    announce();
    return () => {
      openTasks--;
      announce();
    };
  }, [open]);
}

/** Whether going there now would show something new, without dropping unfinished work. */
export function useCanGo(to?: Destination) {
  const can = () => !!to && openTasks === 0 && (!!to.params || to.tab !== current);
  return useSyncExternalStore(subscribe, can, can);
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
