import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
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
import { useTaskOpen } from '../utils/tabs';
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
  /** Top area. Always visible, and drags the sheet with a finger or a mouse. */
  header: React.ReactNode;
  children: React.ReactNode;
  /** Dialogs that belong to the sheet; drawn over the whole screen. */
  dialogs?: React.ReactNode;
  /** A full-height sheet that is a screen of its own (see RootNavigator). */
  page?: boolean;
  /**
   * Has something to type in. On phones it is tall from the start and hangs from the top, so
   * the keyboard covers its empty lower part instead of pushing it around.
   */
  typing?: boolean;
}

const SLIDE_MS = 280;
/** Whether typing brings up a keyboard on the screen. */
const screenKeyboard = Platform.OS !== 'web'
  || (typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);

const SheetScroll = createContext<(y: number) => void>(() => {});

/**
 * The scrolling part of a sheet. Native builds need it to know when the content is at its
 * top, where pulling down moves the sheet; browsers can look that up themselves.
 */
export function SheetScrollView({ onScroll, ...props }: ScrollViewProps) {
  const report = useContext(SheetScroll);
  if (Platform.OS === 'web') return <ScrollView onScroll={onScroll} {...props} />;
  return (
    <ScrollView
      bounces={false}
      overScrollMode="never"
      scrollEventThrottle={16}
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      {...props}
      onScroll={(e) => {
        report(e.nativeEvent.contentOffset.y);
        onScroll?.(e);
      }}
    />
  );
}

/** A field that is ready to type in when its sheet opens, without disturbing the sheet's slide. */
export function SheetTextInput(props: TextInputProps) {
  const field = useRef<React.ComponentRef<typeof TextInput>>(null);
  useLayoutEffect(() => {
    if (Platform.OS === 'web') {
      // Phones only open the keyboard during the tap itself. The field is still below the
      // screen then, and the browser must not scroll there.
      (field.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
      return;
    }
    const wait = setTimeout(() => field.current?.focus(), SLIDE_MS + 40);
    return () => clearTimeout(wait);
  }, []);
  return <TextInput ref={field} {...props} />;
}

/**
 * Lets a finger pull the sheet down from anywhere on it, not only the top area. Content that
 * can still scroll up scrolls first.
 */
export function followFinger(panel: HTMLElement, sheet: { move: (dy: number) => void; release: (dy: number, vy: number) => void; reset: () => void }) {
  let start: { x: number; y: number; target: Element } | null = null;
  let pulling = false;
  let last = { y: 0, at: 0, speed: 0 };
  const canScrollUp = (from: Element) => {
    for (let el: Element | null = from; el && el !== panel; el = el.parentElement) {
      if (el.scrollTop > 0 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
    }
    return false;
  };
  const onStart = (e: TouchEvent) => {
    const target = e.target as Element;
    pulling = false;
    // The top area has its own handler, which also works with a mouse
    start = e.touches.length === 1 && !target.closest('[data-sheet-top]')
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY, target } : null;
  };
  const onMove = (e: TouchEvent) => {
    if (!start) return;
    const { clientX, clientY } = e.touches[0];
    const dy = clientY - start.y;
    if (!pulling) {
      const dx = Math.abs(clientX - start.x);
      if (Math.max(dx, Math.abs(dy)) < 5) return;
      if (dy <= dx || !e.cancelable || canScrollUp(start.target)) {
        start = null;
        return;
      }
      pulling = true;
      last = { y: clientY, at: e.timeStamp, speed: 0 };
    }
    e.preventDefault(); // no scrolling, and no tap when the finger lifts
    const time = e.timeStamp - last.at;
    if (time > 0) last = { y: clientY, at: e.timeStamp, speed: (clientY - last.y) / time };
    sheet.move(dy);
  };
  const onEnd = (e: TouchEvent) => {
    if (start && pulling) {
      if (e.type === 'touchcancel') sheet.reset();
      else sheet.release(last.y - start.y, e.timeStamp - last.at < 80 ? last.speed : 0);
    }
    start = null;
    pulling = false;
  };
  panel.addEventListener('touchstart', onStart, { passive: true });
  panel.addEventListener('touchmove', onMove, { passive: false });
  panel.addEventListener('touchend', onEnd);
  panel.addEventListener('touchcancel', onEnd);
}

/** Scrolls the field being typed in out from behind the keyboard, with room for a button below it. */
function showField(panel: HTMLElement) {
  const field = document.activeElement;
  if (!field?.matches('input, textarea') || !panel.contains(field)) return;
  for (let el = field.parentElement; el && el !== panel; el = el.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    const box = field.getBoundingClientRect();
    const view = el.getBoundingClientRect();
    const below = Math.min(box.bottom + 64 - view.bottom, box.top - 16 - view.top);
    if (below > 0) el.scrollBy({ top: below, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    return;
  }
}

/**
 * React Native's <Modal> takes every touch as it lands, and whatever holds a touch is above
 * the sheet, so the sheet is never asked about the drag that follows. Taking the touch below
 * the sheet instead keeps it in reach. Buttons and fields inside still get theirs first.
 */
export const holdTouch = Platform.OS === 'web' ? null : { onStartShouldSetResponder: () => true };

/** The one bottom sheet. Every sheet opens, drags and closes the same way. */
export default function Sheet({ visible, onClose, onClosed, label, header, children, dialogs, page, typing }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const keyboard = useKeyboard();
  const settled = useSettled(visible);

  const tall = page || (!!typing && screenKeyboard);
  // Android makes the page shorter for the keyboard; the sheet's top stays where it was
  const full = useRef({ width, height });
  if (!visible || full.current.width !== width || height > full.current.height) full.current = { width, height };
  const topGap = page ? Math.max(insets.top + 10, 28) : Math.max(insets.top + 10, Math.round(full.current.height * 0.12));

  const offscreen = tall ? height : Math.min(Math.max(height * 0.8, 500), 620);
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
      move(0, 1, tall ? SLIDE_MS : 220);
    } else if (mounted) {
      move(offscreen, 0, tall ? 220 : 180, () => {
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
  useTaskOpen(!!page && visible);

  // Created once, so it must call the latest version
  const request = useRef(requestClose);
  request.current = requestClose;
  const panelHeight = useRef(360);
  const drag = useRef({
    move: (dy: number) => {
      const y = Math.max(0, dy);
      translateY.setValue(y);
      backdrop.setValue(1 - Math.min(y / 350, 1) * 0.7);
    },
    release: (dy: number, vy: number) => {
      // A short sheet sits low, where a finger has little room left to pull
      if (dy > Math.min(90, panelHeight.current * 0.25) || (dy > 20 && vy > 0.5)) {
        haptics.medium();
        request.current();
      } else {
        move(0, 1, 150);
      }
    },
    reset: () => move(0, 1, 150),
  }).current;
  const scrolledBy = useRef(0);
  const reportScroll = useRef((y: number) => { scrolledBy.current = y; }).current;
  if (!visible) scrolledBy.current = 0;
  // Scrolling back up to the top and on must not pull the sheet along
  const fromTop = useRef(true);
  const pans = useRef(
    [false, true].map((body) =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: () => {
          fromTop.current = scrolledBy.current <= 0;
          return false;
        },
        onMoveShouldSetPanResponder: (_, g) =>
          g.dy > 5 && g.dy > Math.abs(g.dx) && !(body && (!fromTop.current || scrolledBy.current > 0)),
        onPanResponderMove: (_, g) => drag.move(g.dy),
        onPanResponderRelease: (_, g) => drag.release(g.dy, g.vy),
        onPanResponderTerminate: drag.reset,
      }),
    ),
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
  const followed = useRef<View>(null);
  const setPanel = useRef((node: View | null) => {
    panel.current = node;
    // An animated view hands over its node again on every frame; listen once
    if (Platform.OS !== 'web' || !node || node === followed.current) return;
    followed.current = node;
    followFinger(node as unknown as HTMLElement, drag);
  }).current;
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

  useEffect(() => {
    if (Platform.OS === 'web' && visible && keyboard.open && panel.current) showField(panel.current as unknown as HTMLElement);
  }, [keyboard.open, keyboard.covered, height]);

  if (!visible && !mounted) return null;

  const content = (
    <View
      style={styles.fill}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      <TouchableWithoutFeedback onPress={() => void (settled() && requestClose())} focusable={false}>
        <Animated.View style={[styles.backdrop, { opacity: backdrop }]} />
      </TouchableWithoutFeedback>
      <Animated.View
        ref={setPanel}
        onLayout={(e) => { panelHeight.current = e.nativeEvent.layout.height; }}
        {...(page ? ({ role: 'dialog', 'aria-modal': true, 'aria-label': label, tabIndex: -1 } as any) : null)}
        style={[
          styles.panel,
          tall && { flex: 1, maxHeight: '100%', marginTop: topGap },
          { transform: [{ translateY }] },
        ]}
      >
        <View {...pans[0].panHandlers} {...({ dataSet: { sheetTop: '' } } as any)} style={styles.dragArea} collapsable={false}>
          <View {...holdTouch}>
            <View style={styles.handle} />
            {shown.current.header}
          </View>
        </View>
        <View {...(Platform.OS === 'web' ? null : pans[1].panHandlers)} style={[styles.body, tall && styles.fillBody, { paddingBottom: keyboard.covered }]} collapsable={false}>
          <View {...holdTouch} style={[styles.body, tall && styles.fillBody]}>
            <SheetScroll.Provider value={reportScroll}>{shown.current.children}</SheetScroll.Provider>
          </View>
        </View>
      </Animated.View>
      {dialogs}
    </View>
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
  body: {
    flexShrink: 1,
    minHeight: 0,
  },
  fillBody: {
    flex: 1,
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
