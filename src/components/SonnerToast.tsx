import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  Text,
  StyleSheet,
  Animated,
  View,
  Platform,
  PanResponder,
} from 'react-native';
import Tap from './Tap';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontSize, Radii, Spacing } from '../theme/theme';
import { Check, AlertTriangle, ChevronRight, Info } from './AppIcons';
import haptics from '../utils/haptics';
import useKeyboard from '../utils/keyboard';
import { tabBarTop } from '../utils/tabBar';
import { switchTab, useCanGo } from '../utils/tabs';
import type { Destination } from '../utils/destinations';

export interface ToastConfig {
  id: string;
  message: string;
  type?: 'success' | 'info' | 'warning';
  action?: {
    label: string;
    onPress: () => void;
  };
  /** Where tapping the message leads. Without it, a tap only dismisses the message. */
  to?: Destination;
  duration?: number;
}

interface Props {
  toast: ToastConfig | null;
  onDismiss: () => void;
}

// Extra height for messages while a screen has buttons of its own above the tab bar
let lift = 0;
const liftListeners = new Set<() => void>();
function setLift(px: number) {
  lift = px;
  liftListeners.forEach((listener) => listener());
}

/** Raises messages by this many pixels while the calling screen needs it (0 for none). */
export function useToastLift(px: number) {
  useEffect(() => {
    if (!px) return;
    setLift(px);
    return () => setLift(0);
  }, [px]);
}

export default function SonnerToast({ toast, onDismiss }: Props) {
  const insets = useSafeAreaInsets();
  const canGo = useCanGo(toast?.to);

  const keyboard = useKeyboard();
  const raised = useSyncExternalStore(
    (listener) => {
      liftListeners.add(listener);
      return () => liftListeners.delete(listener);
    },
    () => lift,
    () => 0,
  );

  // Rises from below, and leaves the same way
  const translateY = useRef(new Animated.Value(32)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.92)).current;
  const timerRef = useRef<any>(null);
  // A second tap while the toast fades out must not run Undo twice, or go somewhere after it
  const actedOn = useRef<string | null>(null);
  // Browsers also report a click where a swipe ends
  const swipedAt = useRef(0);

  // Just above the tab bar, or above the keyboard while typing
  const bottomOffset = keyboard.open
    ? keyboard.covered + 12
    : tabBarTop(insets.bottom) + 14 + raised;

  useEffect(() => {
    if (toast) {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (toast.type === 'warning') haptics.warning();
      else if (toast.type === 'info') haptics.light();
      else haptics.success();

      // Spring entrance
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          tension: 320,
          friction: 24,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          tension: 360,
          friction: 22,
          useNativeDriver: true,
        }),
      ]).start();

      // Auto dismiss with asymmetric quick exit. Toasts with something to tap stay up
      // longer so there is a realistic chance to reach it.
      const duration = toast.duration ?? (toast.action ? 6000 : toast.to ? 4500 : 3200);
      timerRef.current = setTimeout(() => {
        dismissWithAnimation();
      }, duration);
    } else {
      translateY.setValue(32);
      opacity.setValue(0);
      scale.setValue(0.92);
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [toast]);

  const dismissWithAnimation = (draggedBy = 0) => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: draggedBy + 24,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 0.94,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      // A new toast arriving mid-exit restarts the entrance animation, which
      // interrupts this one (finished === false). Only clear when the exit
      // really completed, otherwise the new toast (and its Undo) would vanish.
      if (finished) onDismiss();
    });
  };

  // Swipe down to dismiss
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6,
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        swipedAt.current = Date.now();
        if (g.dy > 20 || g.vy > 0.5) {
          dismissWithAnimation(g.dy);
        } else {
          Animated.timing(translateY, { toValue: 0, duration: 150, useNativeDriver: true }).start();
        }
      },
    })
  ).current;

  if (!toast) return null;

  /** Runs what was tapped, once per message. */
  const act = (run: () => void) => {
    if (actedOn.current === toast.id || Date.now() - swipedAt.current < 100) return;
    actedOn.current = toast.id;
    run();
    dismissWithAnimation();
  };

  const { to } = toast;
  const go = () => {
    if (!to || !canGo) return dismissWithAnimation();
    act(() => {
      haptics.selection();
      switchTab(to.tab, to.params);
    });
  };

  const renderIcon = () => {
    if (toast.type === 'warning') {
      return <AlertTriangle size={14} color="#FBBF24" strokeWidth={2.4} />;
    }
    if (toast.type === 'info') {
      return <Info size={14} color="#60A5FA" strokeWidth={2.4} />;
    }
    return <Check size={14} color="#4ADE80" strokeWidth={2.8} />;
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.container, { bottom: bottomOffset }]}
      role="status"
      accessibilityLiveRegion="polite"
    >
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.toastPill,
          canGo && styles.toastTall,
          {
            opacity,
            transform: [{ translateY }, { scale }],
          },
        ]}
      >
        <View style={styles.specular} />
        <Tap
          activeOpacity={0.88}
          onPress={go}
          style={styles.pillContent}
        >
          <View
            style={[
              styles.iconWrap,
              toast.type === 'warning' && styles.iconWrapWarning,
              toast.type === 'info' && styles.iconWrapInfo,
              (!toast.type || toast.type === 'success') && styles.iconWrapSuccess,
            ]}
          >
            {renderIcon()}
          </View>
          <View style={styles.texts}>
            <Text style={styles.message} numberOfLines={toast.type === 'warning' ? 4 : 2}>
              {toast.message}
            </Text>
            {to && canGo && (
              <View style={styles.leadsTo}>
                <Text style={styles.leadsToText}>{to.label}</Text>
                <ChevronRight size={10} color="rgba(255, 255, 255, 0.78)" />
              </View>
            )}
          </View>
        </Tap>

        {toast.action && (
          <Tap
            activeOpacity={0.7}
            onPress={() => act(() => toast.action?.onPress())}
            style={styles.actionBtn}
          >
            <Text style={styles.actionText}>{toast.action.label}</Text>
          </Tap>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    alignItems: 'center',
    zIndex: 200, // over the tab bar, under sheets and dialogs so it never covers their buttons
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 20, 19, 0.94)',
    borderRadius: Radii.pill,
    paddingLeft: 12,
    paddingRight: 14,
    paddingVertical: 9,
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    maxWidth: 390,
    overflow: 'hidden',
    position: 'relative',
    ...Platform.select({
      web: {
        touchAction: 'none',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
      } as any,
      default: {},
    }),
  },
  toastTall: {
    borderRadius: 22,
  },
  pillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flexShrink: 1,
  },
  specular: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  iconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapSuccess: {
    backgroundColor: 'rgba(34, 197, 94, 0.18)',
  },
  iconWrapWarning: {
    backgroundColor: 'rgba(245, 158, 11, 0.20)',
  },
  iconWrapInfo: {
    backgroundColor: 'rgba(59, 130, 246, 0.20)',
  },
  texts: {
    flexShrink: 1,
    gap: 1,
  },
  leadsTo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  leadsToText: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: FontSize.footnote,
    fontWeight: '500',
  },
  message: {
    color: '#FFFFFF',
    fontSize: FontSize.subhead,
    fontWeight: '600',
    letterSpacing: -0.15,
    flexShrink: 1,
  },
  actionBtn: {
    marginLeft: 4,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: FontSize.caption,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
