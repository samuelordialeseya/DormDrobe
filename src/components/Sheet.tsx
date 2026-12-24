import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import { BackLevel, useBackLayer } from '../utils/backLayers';
import useKeyboard from '../utils/keyboard';
import { prefersReducedMotion } from '../utils/useReducedMotion';
import haptics from '../utils/haptics';
import useSettled from '../utils/useSettled';
import { SHEET_MAX_WIDTH } from './AppShell';
import PressableScale from './PressableScale';
import { X } from './AppIcons';

interface Props {
  visible: boolean;
  /**
   * Asked to close by a drag, a tap outside, Back or Escape.
   * Return false to stay open, e.g. to ask about unsaved changes.
   */
  onClose: () => boolean | void;
  /** The sheet has finished sliding away. */
  onClosed?: () => void;
  /** What screen readers call the sheet. */
  label: string;
  /** Top area. Always visible, and drags the sheet. */
  header: React.ReactNode;
  children: React.ReactNode;
  /** Dialogs that belong to the sheet; drawn over the whole screen. */
  dialogs?: React.ReactNode;
  /** A full-height sheet that is a screen of its own (see RootNavigator). */
  page?: boolean;
}

/** The one bottom sheet. Every sheet opens, drags and closes the same way. */
export default function Sheet({ visible, onClose, onClosed, label, header, children, dialogs, page }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboard();
  const settled = useSettled(visible);

  const offscreen = page ? height : Math.min(Math.max(height * 0.8, 500), 620);
  const translateY = useRef(new Animated.Value(offscreen)).current;
  const backdrop = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);

  // Keep showing the same thing while sliding away, whatever the caller has moved on to
  const shown = useRef({ header, children });
  if (visible) shown.current = { header, children };

  const move = (y: number, scrim: number, duration: number, done?: () => void) => {
    if (prefersReducedMotion()) {
      translateY.setValue(y);
      backdrop.setValue(scrim);
      done?.();
      return;
    }
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: y,
        duration,
        easing: scrim ? Easing.bezier(0.23, 1, 0.32, 1) : Easing.bezier(0.32, 0.72, 0, 1),
        useNativeDriver: true,
      }),
      Animated.timing(backdrop, { toValue: scrim, duration, useNativeDriver: true }),
    ]).start(({ finished }) => finished && done?.());
  };

  const closed = useRef(onClosed);
  closed.current = onClosed;
  useEffect(() => {
    if (visible) {
      setMounted(true);
      translateY.setValue(offscreen);
      backdrop.setValue(0);
      move(0, 1, page ? 280 : 220);
    } else if (mounted) {
      move(offscreen, 0, page ? 220 : 180, () => {
        setMounted(false);
        closed.current?.();
      });
    }
  }, [visible]);

  const requestClose = () => {
    if (!visible) return true;
    const stays = onClose() === false;
    if (stays) move(0, 1, 150);
    return !stays;
  };
  useBackLayer(visible, page ? BackLevel.task : BackLevel.sheet, requestClose);

  // Created once, so it must call the latest version
  const request = useRef(requestClose);
  request.current = requestClose;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 5 && g.dy > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        const y = Math.max(0, g.dy);
        translateY.setValue(y);
        backdrop.setValue(1 - Math.min(y / 350, 1) * 0.7);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.5) {
          haptics.medium();
          request.current();
        } else {
          move(0, 1, 150);
        }
      },
      onPanResponderTerminate: () => move(0, 1, 150),
    }),
  ).current;

  // The control that opened the sheet gets focus back. <Modal> does this too, but not
  // when the sheet starts in a text field, which has focus before <Modal> looks.
  const opener = useRef<HTMLElement | null>(null);
  const wasVisible = useRef(false);
  if (Platform.OS === 'web' && visible && !wasVisible.current) opener.current = document.activeElement as HTMLElement | null;
  wasVisible.current = visible;
  useEffect(() => {
    if (Platform.OS !== 'web' || page || mounted || visible) return;
    if (document.activeElement === document.body) opener.current?.focus?.({ preventScroll: true });
  }, [mounted]);

  // <Modal> handles focus and Escape itself. A page sheet is part of the app's own page.
  const panel = useRef<View>(null);
  useEffect(() => {
    if (!page || Platform.OS !== 'web') return;
    const before = document.activeElement as HTMLElement | null;
    (panel.current as unknown as HTMLElement)?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') request.current();
    };
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keyup', onKey);
      setTimeout(() => before?.focus?.({ preventScroll: true }), 0);
    };
  }, [page]);

  if (!visible && !mounted) return null;

  const content = (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.fill, { paddingBottom: keyboard.covered }]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      <TouchableWithoutFeedback onPress={() => void (settled() && requestClose())} focusable={false}>
        <Animated.View style={[styles.backdrop, { opacity: backdrop }]} />
      </TouchableWithoutFeedback>
      <Animated.View
        ref={panel}
        {...(page ? ({ role: 'dialog', 'aria-modal': true, 'aria-label': label, tabIndex: -1 } as any) : null)}
        style={[
          styles.panel,
          page && { flex: 1, maxHeight: '100%', marginTop: Math.max(insets.top + 10, 28) },
          { transform: [{ translateY }] },
        ]}
      >
        <View {...pan.panHandlers} style={styles.dragArea}>
          <View style={styles.handle} />
          {shown.current.header}
        </View>
        {shown.current.children}
      </Animated.View>
      {dialogs}
    </KeyboardAvoidingView>
  );

  if (page) return content;
  return (
    <Modal visible transparent animationType="none" onRequestClose={() => void requestClose()} aria-label={label}>
      {content}
    </Modal>
  );
}

/** Title row for a sheet, with its close button or other actions on the right. */
export function SheetHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export function SheetCloseButton({ onPress }: { onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} accessibilityLabel="Close" style={styles.closeBtn}>
      <X size={18} color={Colors.textTertiary} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(20, 20, 19, 0.45)',
  },
  panel: {
    width: '100%',
    maxWidth: SHEET_MAX_WIDTH,
    maxHeight: '88%',
    flexShrink: 1,
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: Colors.bgBase,
    borderTopLeftRadius: Radii.xxl,
    borderTopRightRadius: Radii.xxl,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 16,
    ...Platform.select({ web: { outlineStyle: 'none' } as any, default: {} }),
  },
  dragArea: {
    // The browser would otherwise take the drag for a scroll
    ...Platform.select({ web: { touchAction: 'none' } as any, default: {} }),
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    borderRadius: 2.5,
    marginTop: 10,
    marginBottom: 12,
    backgroundColor: 'rgba(20, 20, 19, 0.22)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.md,
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: FontSize.headline,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    lineHeight: 18,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
});
