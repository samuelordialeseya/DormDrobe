import React, { useRef, useCallback } from 'react';
import {
  AccessibilityRole,
  AccessibilityState,
  Animated,
  TouchableWithoutFeedback,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { ariaState, HitArea, HitProps } from './Tap';
import { prefersReducedMotion } from '../utils/useReducedMotion';

interface PressableScaleProps extends HitProps {
  children?: React.ReactNode;
  onPress?: () => void;
  /** Scale to shrink to on press-in. Default 0.96 */
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
}

/**
 * Pressable that smoothly scales down on press-in and springs back on release.
 * Gives every interactive element a tactile, "glass" feel.
 */
export default function PressableScale({
  children,
  onPress,
  scaleTo = 0.96,
  style,
  disabled = false,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
  hitWidth,
  hitHeight,
}: PressableScaleProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const pressable = !!onPress && !disabled;
  const role = accessibilityRole ?? (onPress ? 'button' : undefined);

  const handlePressIn = useCallback(() => {
    if (prefersReducedMotion()) return;
    Animated.spring(scale, {
      toValue: scaleTo,
      useNativeDriver: true,
      tension: 400,
      friction: 20,
    }).start();
  }, [scaleTo]);

  const handlePressOut = useCallback(() => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      tension: 300,
      friction: 18,
    }).start();
  }, []);

  return (
    <TouchableWithoutFeedback
      onPress={pressable ? onPress : undefined}
      onPressIn={pressable ? handlePressIn : undefined}
      onPressOut={pressable ? handlePressOut : undefined}
      disabled={disabled}
      focusable={pressable}
      accessible={onPress ? undefined : false}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
    >
      <Animated.View
        style={[{ transform: [{ scale }] }, style]}
        {...ariaState(role, accessibilityState)}
      >
        {onPress && <HitArea width={hitWidth} height={hitHeight} />}
        {children}
      </Animated.View>
    </TouchableWithoutFeedback>
  );
}
