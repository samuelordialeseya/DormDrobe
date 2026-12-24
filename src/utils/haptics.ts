import { Platform } from 'react-native';

/**
 * Tiny haptics layer, shaped like the native vocabulary (selection / impact /
 * notification) so call sites read the same as they would with expo-haptics.
 *
 * - Android browsers & installed PWA: Vibration API (navigator.vibrate).
 * - iOS Safari: the Vibration API does not exist, so every call is a silent no-op.
 * - Native builds and Expo Go: silent. React Native's Vibration ignores short lengths on
 *   iPhones and plays the full ringing buzz; a real tap there needs expo-haptics.
 * - Respects prefers-reduced-motion as a "less physical feedback" preference.
 *
 * Patterns are kept very short on purpose: long buzzes feel like a web page,
 * 8–15 ms ticks feel like a native taptic engine.
 */

type Pattern = number | number[];

function reducedMotion(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function buzz(pattern: Pattern) {
  if (reducedMotion()) return;
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Some browsers throw when vibrate is called outside a user gesture; ignore.
  }
}

export const haptics = {
  /** Moving between options: tabs, segmented controls, chips. */
  selection: () => buzz(8),
  /** A button that commits something small (Wear, status change). */
  light: () => buzz(12),
  /** A heavier commit: a sheet snapping closed, drag released past threshold. */
  medium: () => buzz(18),
  /** Task finished successfully. */
  success: () => buzz([12, 60, 18]),
  /** Something needs attention before continuing (destructive confirm). */
  warning: () => buzz([20, 80, 20]),
  /** An action failed. */
  error: () => buzz([25, 50, 25, 50, 25]),
};

export default haptics;
