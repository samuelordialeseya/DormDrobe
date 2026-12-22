import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

let reduced = false;
const listeners = new Set<() => void>();
const set = (value: boolean) => {
  reduced = value;
  listeners.forEach((listener) => listener());
};
// The web answer is available at once, so the first screen doesn't animate either.
if (typeof window !== 'undefined' && window.matchMedia) {
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
AccessibilityInfo.isReduceMotionEnabled?.().then(set).catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', set);

/** For animation callbacks, which run outside React. */
export const prefersReducedMotion = () => reduced;

/** Whether the person asked their device to cut down on movement. */
export default function useReducedMotion() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    prefersReducedMotion,
    () => false,
  );
}
