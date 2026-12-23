import { useSyncExternalStore } from 'react';
import { Keyboard, Platform } from 'react-native';

interface KeyboardState {
  open: boolean;
  /** Pixels at the bottom of the page hidden behind it (iPhones; Android shrinks the page). */
  covered: number;
}

const closed: KeyboardState = { open: false, covered: 0 };
let state = closed;
const listeners = new Set<() => void>();

function set(open: boolean, covered: number) {
  if (state.open === open && state.covered === covered) return;
  state = open ? { open, covered } : closed;
  listeners.forEach((listener) => listener());
}

if (Platform.OS !== 'web') {
  Keyboard.addListener('keyboardDidShow', () => set(true, 0));
  Keyboard.addListener('keyboardDidHide', () => set(false, 0));
} else if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
  // Browsers don't report the keyboard. It is open when a field has focus and the
  // visible height is well below the tallest seen at this width. Focus alone isn't
  // enough: Android can hide the keyboard and leave the field focused.
  const viewport = window.visualViewport;
  let width = window.innerWidth;
  let tallest = window.innerHeight;
  const read = () => {
    tallest = window.innerWidth === width ? Math.max(tallest, window.innerHeight) : window.innerHeight;
    width = window.innerWidth;
    const typing = !!document.activeElement?.matches('input, textarea');
    const visible = viewport ? viewport.height * viewport.scale : window.innerHeight;
    const open = typing && tallest - visible > 120;
    const hidden = viewport && viewport.scale === 1 ? window.innerHeight - viewport.height - viewport.offsetTop : 0;
    set(open, open ? Math.max(0, Math.round(hidden)) : 0);
  };
  // Wait a moment: moving between fields briefly leaves neither focused.
  const later = () => setTimeout(read, 0);
  window.addEventListener('resize', later);
  viewport?.addEventListener('resize', later);
  viewport?.addEventListener('scroll', later);
  document.addEventListener('focusin', later);
  document.addEventListener('focusout', later);
}

/** Whether the on-screen keyboard is showing. */
export default function useKeyboard() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => closed,
  );
}
