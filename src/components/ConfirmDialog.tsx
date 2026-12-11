import React from 'react';
import { View, Text, StyleSheet, TouchableWithoutFeedback } from 'react-native';
import { Colors, Radii, Spacing } from '../theme/theme';
import PressableScale from './PressableScale';
import haptics from '../utils/haptics';

export interface ConfirmDialogAction {
  label: string;
  onPress: () => void;
  /** primary = filled dark button, destructive = red text, default = plain */
  variant?: 'primary' | 'destructive' | 'default';
}

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  actions: ConfirmDialogAction[];
  /** Called when the backdrop is tapped (treated like "cancel"). */
  onDismiss: () => void;
}

/**
 * In-app confirmation dialog that works the same on iOS, Android and web.
 * (React Native's `Alert.alert` is a silent no-op on react-native-web.)
 *
 * Render it inside the screen/sheet it belongs to; it covers its parent with
 * an absolutely positioned overlay rather than opening a separate Modal.
 */
export default function ConfirmDialog({ visible, title, message, actions, onDismiss }: Props) {
  if (!visible) return null;

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <TouchableWithoutFeedback onPress={onDismiss} accessibilityLabel="Dismiss dialog">
        <View style={styles.backdrop} />
      </TouchableWithoutFeedback>

      <View style={styles.card} accessibilityRole="alert">
        <Text style={styles.title}>{title}</Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}

        <View style={styles.actions}>
          {actions.map((a) => (
            <PressableScale
              key={a.label}
              scaleTo={0.97}
              onPress={() => {
                if (a.variant === 'destructive') haptics.warning();
                else haptics.light();
                a.onPress();
              }}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              style={[styles.btn, a.variant === 'primary' && styles.btnPrimary]}
            >
              <Text
                style={[
                  styles.btnText,
                  a.variant === 'primary' && styles.btnTextPrimary,
                  a.variant === 'destructive' && styles.btnTextDestructive,
                ]}
              >
                {a.label}
              </Text>
            </PressableScale>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    elevation: 1000,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(20, 20, 19, 0.35)',
  },
  card: {
    width: '86%',
    maxWidth: 340,
    backgroundColor: Colors.bgLayer,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.textPrimary,
    letterSpacing: -0.2,
  },
  message: {
    marginTop: Spacing.sm,
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textSecondary,
  },
  actions: {
    marginTop: Spacing.lg,
    gap: Spacing.sm,
  },
  btn: {
    minHeight: 44,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgSubtle,
    paddingHorizontal: Spacing.lg,
  },
  btnPrimary: {
    backgroundColor: Colors.accent,
  },
  btnText: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  btnTextPrimary: {
    color: Colors.white,
  },
  btnTextDestructive: {
    color: Colors.statusMisplaced,
  },
});
