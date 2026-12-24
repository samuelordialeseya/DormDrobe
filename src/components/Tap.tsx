import React from 'react';
import {
  AccessibilityRole,
  AccessibilityState,
  Platform,
  StyleSheet,
  TouchableOpacity,
  TouchableOpacityProps,
  View,
} from 'react-native';

/**
 * React Native Web ignores `accessibilityState`, so selected, checked and
 * expanded never reach a screen reader. This spells the state out as ARIA.
 */
export function ariaState(role?: AccessibilityRole, state?: AccessibilityState) {
  if (Platform.OS !== 'web' || !state) return {};
  const { selected, checked, expanded, disabled, busy } = state;
  const toggled = checked ?? selected;
  return {
    ...(role === 'tab' && { 'aria-selected': !!selected }),
    ...((role === 'radio' || role === 'checkbox' || role === 'switch') && { 'aria-checked': toggled }),
    ...((!role || role === 'button') && toggled !== undefined && { 'aria-pressed': !!toggled }),
    ...(expanded !== undefined && { 'aria-expanded': expanded }),
    ...(disabled !== undefined && { 'aria-disabled': !!disabled }),
    ...(busy !== undefined && { 'aria-busy': !!busy }),
  } as object;
}

/**
 * React Native Web ignores `hitSlop` too. This invisible layer sits behind a
 * control's content and widens where it can be tapped without moving anything.
 */
export function HitArea({ width = 44, height = 44 }: { width?: number; height?: number }) {
  if (Platform.OS !== 'web') return null;
  return <View style={[styles.hit, { minWidth: width, minHeight: height }]} />;
}

export interface HitProps {
  /** Smallest tappable size. Lower `hitWidth` where neighbours sit close together. */
  hitWidth?: number;
  hitHeight?: number;
}

/** The app's tappable element: announced as a button, with a finger-sized target. */
export default function Tap({
  children,
  accessibilityRole = 'button',
  accessibilityState,
  hitWidth,
  hitHeight,
  ...rest
}: TouchableOpacityProps & HitProps) {
  return (
    <TouchableOpacity
      {...rest}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      {...ariaState(accessibilityRole, accessibilityState)}
    >
      <HitArea width={hitWidth} height={hitHeight} />
      {children}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  hit: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: '100%',
    height: '100%',
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
    zIndex: -1,
  },
});
