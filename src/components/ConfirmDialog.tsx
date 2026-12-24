import React, { useEffect, useRef } from 'react';
import { Modal, Platform, ScrollView, View, Text, StyleSheet, TouchableWithoutFeedback } from 'react-native';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import PressableScale from './PressableScale';
import haptics from '../utils/haptics';
import { BackLevel, useBackLayer } from '../utils/backLayers';
import useSettled from '../utils/useSettled';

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
  /** The chosen action is running, so nothing can be pressed or dismissed. */
  busy?: boolean;
}

/**
 * In-app confirmation dialog that works the same on iOS, Android and web.
 * (React Native's `Alert.alert` is a silent no-op on react-native-web.)
 *
 * Render it inside the sheet it belongs to; it covers its parent with an
 * absolutely positioned overlay. For a dialog over a screen, use ScreenDialog.
 */
export default function ConfirmDialog({ visible, title, message, actions, onDismiss, busy = false }: Props) {
  const overlayRef = useRef<React.ComponentRef<typeof View>>(null);
  const settled = useSettled(visible);
  const requestDismiss = () => {
    if (busy) return false;
    onDismiss();
  };
  const dismiss = useRef(requestDismiss);
  dismiss.current = requestDismiss;
  useBackLayer(visible, BackLevel.dialog, requestDismiss);

  // On the web this isn't a <Modal>, so it handles the keyboard itself:
  // focus moves in, Tab stays inside, Escape cancels, focus goes back after.
  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const buttons = () =>
      Array.from((overlayRef.current as unknown as HTMLElement)?.querySelectorAll('button') ?? []);
    const before = document.activeElement as HTMLElement | null;
    buttons()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation(); // don't also close the sheet underneath
        if (event.type === 'keyup') dismiss.current();
      } else if (event.key === 'Tab' && event.type === 'keydown') {
        const all = buttons();
        const next = all.indexOf(document.activeElement as HTMLButtonElement) + (event.shiftKey ? -1 : 1);
        all[(next + all.length) % all.length]?.focus();
        event.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      before?.focus?.();
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <View ref={overlayRef} style={styles.overlay} role="alertdialog" aria-modal aria-label={title} accessibilityViewIsModal>
      <TouchableWithoutFeedback onPress={() => void (settled() && requestDismiss())} focusable={false}>
        <View style={styles.backdrop} />
      </TouchableWithoutFeedback>

      <View style={styles.card}>
        {/* Scrolls when the screen is too short, so the buttons always stay in reach */}
        <ScrollView style={styles.words}>
          <Text style={styles.title}>{title}</Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </ScrollView>

        <View style={styles.actions}>
          {actions.map((a) => (
            <PressableScale
              key={a.label}
              scaleTo={0.97}
              onPress={() => {
                if (!settled()) return;
                if (a.variant === 'destructive') haptics.warning();
                else haptics.light();
                a.onPress();
              }}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              style={[styles.btn, a.variant === 'primary' && styles.btnPrimary, busy && styles.btnBusy]}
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

/** The same dialog over a whole screen, tab bar included. */
export function ScreenDialog(props: Props) {
  // Mounted only while open, so <Modal> gives focus back to what was focused before
  if (!props.visible) return null;
  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={() => {
        if (!props.busy) props.onDismiss();
      }}
      aria-label={props.title}
    >
      <View style={{ flex: 1 }}>
        <ConfirmDialog {...props} />
      </View>
    </Modal>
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
    maxHeight: '94%',
    backgroundColor: Colors.bgLayer,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  words: {
    flexGrow: 0,
    flexShrink: 1,
  },
  title: {
    fontSize: FontSize.headline,
    fontWeight: '700',
    color: Colors.textPrimary,
    letterSpacing: -0.2,
  },
  message: {
    marginTop: Spacing.sm,
    fontSize: FontSize.callout,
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
  btnBusy: {
    opacity: 0.5,
  },
  btnText: {
    fontSize: FontSize.body,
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
