import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CATEGORY_LABELS,
  ClothingItem,
  Location,
  formatTimes,
  getWornCount,
  isIntimatesItem,
  isSockItem,
} from '../types/wardrobe';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import { useWardrobe } from '../context/WardrobeContext';
import { toPiece } from '../utils/destinations';
import { BackLevel, useBackLayer } from '../utils/backLayers';
import { prefersReducedMotion } from '../utils/useReducedMotion';
import haptics from '../utils/haptics';
import ClothingCard, { HELD_SCALE, HeldCard, Rect, resolveColor } from './ClothingCard';
import { formatRelativeTime } from './GarmentDetailSheet';
import { useRewearPrompt } from './RewearPromptModal';
import { followFinger, holdTouch } from './Sheet';
import IntimatesMockupBadge from './IntimatesMockupBadge';
import StatusBadge from './StatusBadge';
import Tap from './Tap';
import { CategoryIcon, Check, ChevronRight, Edit3, LocationIcon, Luggage, Shirt, Waves } from './AppIcons';

/** A held piece, its card in the list, and how that card looks there. */
export interface Peek {
  item: ClothingItem;
  from: HeldCard;
  card: { showQuickAction: boolean; hideLocation: boolean };
}

interface Props {
  /** Opens the pop-up. It keeps track of itself, so the list behind it isn't drawn again. */
  ref: React.Ref<(peek: Peek) => void>;
  onDetails: (item: ClothingItem) => void;
  onEdit: (item: ClothingItem) => void;
}

interface MenuItem {
  label: string;
  icon: React.ReactNode;
  /** Runs right away, or once the pop-up is gone when it opens something else. */
  run: () => void;
  after?: boolean;
}

/**
 * This opens under a finger that is still holding the card. Letting go makes browsers click
 * whatever is there now, so clicks only count once a new press has started on the pop-up.
 */
function ignoreRelease(page: HTMLElement) {
  let ready = false;
  const lifted = () => setTimeout(() => { ready = true; }, 400); // for screen readers, which click without a press
  for (const type of ['touchend', 'touchcancel', 'mouseup']) window.addEventListener(type, lifted, { once: true, capture: true });
  for (const type of ['pointerdown', 'keydown']) page.addEventListener(type, () => { ready = true; }, true);
  page.addEventListener('click', (e) => {
    if (ready) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}

/** Holding a piece shows it big, with the short version of its details and a small menu. */
export default function GarmentPeek({ ref, onDetails, onEdit }: Props) {
  const [peek, setPeek] = useState<Peek | null>(null);
  useImperativeHandle(ref, () => setPeek, []);
  const { currentLocation, getLocationLabel, updateItem, showToast, advanceItemStatus, wearItemAgain } = useWardrobe();
  const { requestWear, rewearModal } = useRewearPrompt();

  const menuFor = (item: ClothingItem): MenuItem[] => {
    const moveTo = (location: Location) => {
      updateItem(item.id, { location });
      showToast({
        message: `Moved to ${getLocationLabel(location)}`,
        type: 'success',
        to: toPiece(item.id),
        action: { label: 'Undo', onPress: () => updateItem(item.id, { location: item.location }) },
      });
    };
    const advance = () => advanceItemStatus(item.id);
    const color = Colors.textPrimary;
    const status: MenuItem[] =
      item.status === 'clean'
        ? [{ label: 'Wear', icon: <Shirt size={20} color={color} />, run: advance }]
        : item.status === 'worn'
        ? [
            {
              label: 'Wear Again',
              icon: <Shirt size={20} color={color} />,
              run: () => requestWear({ items: [item], onConfirm: () => wearItemAgain(item.id) }),
              after: true,
            },
            { label: 'To Laundry', icon: <Waves size={20} color={color} />, run: advance },
          ]
        : item.status === 'in_laundry' || item.status === 'drying'
        ? [{ label: 'Mark Clean', icon: <Check size={18} color={color} />, run: advance }]
        : [];
    return [
      ...status,
      item.location === 'in_transit_bag'
        ? { label: 'Take Out of Bag', icon: <Luggage size={20} color={color} />, run: () => moveTo(currentLocation) }
        : { label: 'Pack in Bag', icon: <Luggage size={20} color={color} />, run: () => moveTo('in_transit_bag') },
      { label: 'Edit', icon: <Edit3 size={18} color={color} />, run: () => onEdit(item), after: true },
      { label: 'See Details', icon: <ChevronRight size={16} color={color} />, run: () => onDetails(item), after: true },
    ];
  };

  return (
    <>
      {peek && <PeekView key={peek.item.id} {...peek} menu={menuFor(peek.item)} onClosed={() => setPeek(null)} />}
      {rewearModal}
    </>
  );
}

/** Points along the way, for the parts of the motion that aren't a straight line. */
const STEPS = [-0.05, 0, 0.04, 0.08, 0.14, 0.2, 0.3, 0.4, 0.55, 0.7, 0.85, 1, 1.08];

/**
 * The card stretches into the big one the way iPhone menus do: its frame goes from one shape to
 * the other, while what is inside keeps its proportions and stays at the top.
 */
function stretch(grow: Animated.Value, from: Rect, to: Rect, swell: number) {
  const line = (start: number, end: number) => grow.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  const wide = (from.width * swell) / to.width;
  const tall = (from.height * swell) / to.height;
  const at = (start: number, p: number) => start + (1 - start) * p;
  const inside = (height: number, extra: number) => {
    const scales = STEPS.map((p) => (extra * at(wide, p)) / at(tall, p));
    const along = (outputRange: number[]) => grow.interpolate({ inputRange: STEPS, outputRange, extrapolate: 'clamp' });
    return [{ translateY: along(scales.map((scale) => (height / 2) * (scale - 1))) }, { scaleY: along(scales) }];
  };
  return {
    frame: [
      { translateX: line(from.x + from.width / 2 - to.x - to.width / 2, 0) },
      { translateY: line(from.y + from.height / 2 - to.y - to.height / 2, 0) },
      { scaleX: line(wide, 1) },
      { scaleY: line(tall, 1) },
    ],
    big: inside(to.height, 1),
    small: [...inside(from.height, to.width / from.width), { scaleX: to.width / from.width }],
  };
}

function PeekView({ item: live, from, card, menu: liveMenu, onClosed }: Peek & { menu: MenuItem[]; onClosed: () => void }) {
  const { getLocationLabel } = useWardrobe();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // What it showed when it opened, so nothing changes under the finger while it fades away
  const { item, menu } = useRef({ item: live, menu: liveMenu }).current;

  const [open, setOpen] = useState(true);

  // ── Size: the picture takes the room that the words and the menu leave ──
  const sidePad = Spacing.lg ?? 16;
  const leftInset = insets.left ?? 0;
  const rightInset = insets.right ?? 0;
  const availableWidth = Math.max(0, width - leftInset - rightInset - sidePad * 2);
  const menuWidth = Math.min(MENU_WIDTH, availableWidth);
  const sideways =
    width > height &&
    height < 480 &&
    availableWidth >= MIN_SIDEWAYS_CARD + GAP + menuWidth;
  const [wordsHeight, setWordsHeight] = useState(0);
  const [menuHeight, setMenuHeight] = useState(0);
  const room = height - insets.top - insets.bottom - EDGE * 2 - wordsHeight;
  const cardWidth = sideways
    ? Math.min(availableWidth - menuWidth - GAP, 340)
    : Math.min(availableWidth, 400);
  const picture = Math.round(Math.max(120, Math.min(cardWidth, sideways ? room : room - menuHeight - GAP)));

  const openedAt = useRef(width).current;
  const turned = useRef(false);
  turned.current = width !== openedAt;

  // ── Motion: the card stretches out of the list, and goes back into its place ──
  const grow = useRef(new Animated.Value(0)).current;
  const swap = useRef(new Animated.Value(0)).current; // from the small card's words to the big one's
  const fade = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const stay = useRef(new Animated.Value(1)).current;
  const slot = useRef<React.ComponentRef<typeof View>>(null);
  const [to, setTo] = useState<Rect | null>(null);
  const [swell, setSwell] = useState(prefersReducedMotion() ? 1 : HELD_SCALE);
  const [moving, setMoving] = useState(true);
  // Unpacking a big photo takes a moment, which would show as a hitch halfway
  const [ready, setReady] = useState(!item.imageUrl || isIntimatesItem(item));
  useEffect(() => {
    const wait = setTimeout(() => setReady(true), 180);
    return () => clearTimeout(wait);
  }, []);
  const grown = useRef(false);
  const closing = useRef(false);

  const measure = () => {
    if (to || !wordsHeight || !menuHeight) return;
    slot.current?.measureInWindow((x, y, w, h) => {
      // Not laid out with the picture's final size yet: this runs again then
      if (w && Math.abs(h - picture - wordsHeight) < 3) setTo((now) => now ?? { x, y, width: w, height: h });
    });
  };
  useEffect(measure, [wordsHeight, menuHeight, picture]);

  useEffect(() => {
    if (!to || !ready || closing.current) return;
    from.hide(true);
    const arrived = () => {
      if (closing.current) return;
      grown.current = true;
      setMoving(false);
    };
    if (prefersReducedMotion()) {
      for (const value of [grow, swap, fade]) value.setValue(1);
      arrived();
      return;
    }
    Animated.parallel([
      Animated.spring(grow, { toValue: 1, stiffness: 380, damping: 31, mass: 1, useNativeDriver: true }),
      Animated.timing(swap, { toValue: 1, delay: 20, duration: 110, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start(({ finished }) => finished && arrived());
  }, [to, ready]);
  useEffect(() => () => from.hide(false), []);

  /** `changed`: the piece may have moved in the list, so there is no place to go back to. */
  const close = (then?: () => void, changed = false) => {
    if (closing.current) return;
    closing.current = true;
    setOpen(false);
    const done = () => {
      from.hide(false);
      onClosed();
      // A phone needs this window gone before it can show the next one
      if (then) setTimeout(then, Platform.OS === 'web' ? 0 : 60);
    };
    if (prefersReducedMotion() || !to) return void setTimeout(done, 0);
    const ease = Easing.bezier(0.22, 0.9, 0.3, 1);
    const dim = Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true });
    if (changed || turned.current) {
      from.hide(false);
      Animated.parallel([dim, Animated.timing(stay, { toValue: 0, duration: 170, easing: ease, useNativeDriver: true })]).start(done);
      return;
    }
    setMoving(true);
    if (grown.current) setSwell(1); // looks the same from here, and lands at the card's own size
    Animated.parallel([
      dim,
      Animated.timing(grow, { toValue: 0, duration: 290, easing: ease, useNativeDriver: true }),
      Animated.timing(swap, { toValue: 0, delay: 20, duration: 110, useNativeDriver: true }),
      Animated.timing(drag, { toValue: 0, duration: 290, easing: ease, useNativeDriver: true }),
    ]).start(done);
  };
  useBackLayer(open, BackLevel.sheet, () => close());

  // ── Pulling it down closes it. While there is more to scroll to, scrolling comes first. ──
  const closeNow = useRef(close);
  closeNow.current = close;
  const [contentHeight, setContentHeight] = useState(0);
  const scrolls = contentHeight > height + 1;
  const pull = useRef({
    move: (dy: number) => {
      if (!closing.current) drag.setValue(Math.max(0, dy));
    },
    release: (dy: number, vy: number) => {
      if (dy > 90 || (dy > 20 && vy > 0.5)) closeNow.current();
      else pull.reset();
    },
    reset: () => {
      if (!closing.current) Animated.spring(drag, { toValue: 0, tension: 300, friction: 26, useNativeDriver: true }).start();
    },
  }).current;
  const scrolledBy = useRef(0);
  const fromTop = useRef(true);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        fromTop.current = scrolledBy.current <= 0;
        return false;
      },
      onMoveShouldSetPanResponder: (_, g) =>
        fromTop.current && scrolledBy.current <= 0 && g.dy > 6 && g.dy > Math.abs(g.dx),
      onPanResponderMove: (_, g) => pull.move(g.dy),
      onPanResponderRelease: (_, g) => pull.release(g.dy, g.vy),
      onPanResponderTerminate: pull.reset,
    }),
  ).current;
  const root = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || !root.current) return;
    const page = root.current as unknown as HTMLElement;
    followFinger(page, pull);
    ignoreRelease(page);
    // Still holding: the browser would offer its own menu for the picture
    page.addEventListener('contextmenu', (e) => e.preventDefault());
  }, []);

  const motion = to && stretch(grow, from, to, swell);
  // The menu comes out from under the card's lower corner
  const menuStart = 0.5;
  const menuMotion = to && [
    { translateX: grow.interpolate({ inputRange: [0, 1], outputRange: [(sideways ? 0 : from.x - to.x) - (menuWidth * (1 - menuStart)) / 2, 0] }) },
    {
      translateY: grow.interpolate({
        inputRange: [0, 1],
        outputRange: [(sideways ? 0 : from.y + from.height - to.y - to.height - GAP * 2) - (menuHeight * (1 - menuStart)) / 2, 0],
      }),
    },
    { scale: grow.interpolate({ inputRange: [0, 1], outputRange: [menuStart, 1] }) },
  ];

  const worn = getWornCount(item);
  const facts = [
    item.brand?.trim(),
    CATEGORY_LABELS[item.category],
  ].filter(Boolean).join(' · ');

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()} aria-label={item.name}>
      <View ref={root} style={styles.fill} pointerEvents={open ? 'auto' : 'none'} {...(Platform.OS === 'web' ? null : pan.panHandlers)}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.dim, { opacity: fade }]} pointerEvents="none" />

        <ScrollView
          scrollEnabled={scrolls}
          bounces={false}
          overScrollMode="never"
          scrollEventThrottle={16}
          onScroll={(e) => { scrolledBy.current = e.nativeEvent.contentOffset.y; }}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={(_, h) => setContentHeight(h)}
          contentContainerStyle={[
            styles.content,
            {
              minHeight: height,
              paddingTop: insets.top + EDGE,
              paddingBottom: insets.bottom + EDGE,
              paddingLeft: leftInset + sidePad,
              paddingRight: rightInset + sidePad,
            },
          ]}
        >
          <TouchableWithoutFeedback onPress={() => close()} focusable={false} accessibilityRole="button" accessibilityLabel="Close">
            <View style={StyleSheet.absoluteFill} />
          </TouchableWithoutFeedback>

          <Animated.View
            pointerEvents="box-none"
            {...holdTouch}
            style={[
              {
                gap: GAP,
                // Until everything is measured
                opacity: to && ready ? stay : UNSEEN,
                transform: [
                  { translateY: drag },
                  { scale: Animated.multiply(
                    drag.interpolate({ inputRange: [0, 320], outputRange: [1, 0.86], extrapolate: 'clamp' }),
                    stay.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }),
                  ) },
                ],
              },
              sideways ? styles.sideways : { width: cardWidth },
            ]}
          >
            {/* Stays put, so it can be measured while the card moves */}
            <View ref={slot} collapsable={false} onLayout={measure} style={[styles.slot, { width: cardWidth }]}>
              <Animated.View style={[styles.frame, motion && { transform: motion.frame }]}>
                {moving && to && motion && (
                  <Animated.View
                    ref={setInert}
                    aria-hidden
                    pointerEvents="none"
                    style={[
                      styles.small,
                      {
                        left: (to.width - from.width) / 2,
                        width: from.width,
                        height: from.height,
                        opacity: swap.interpolate({ inputRange: [0, 0.98, 1], outputRange: [1, 1, 0] }),
                        transform: motion.small,
                      },
                    ]}
                  >
                    <ClothingCard item={item} large {...card} />
                  </Animated.View>
                )}
                <Animated.View style={[styles.big, { opacity: swap.interpolate({ inputRange: [0, 1], outputRange: [UNSEEN, 1] }) }, motion && { transform: motion.big }]}>
                  <View testID="peek-picture" style={[styles.picture, { height: picture }]}>
                    {isIntimatesItem(item) ? (
                      // The big drawing has words that need the room
                      <IntimatesMockupBadge item={item} variant={picture < 220 ? 'thumb' : 'hero'} size={picture} style={styles.badge} />
                    ) : item.imageUrl ? (
                      <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="contain" onLoad={() => drawn(() => setReady(true))} />
                    ) : (
                      <CategoryIcon
                        category={isSockItem(item) ? 'socks' : item.category}
                        size={picture * 0.4}
                        color={Colors.textSecondary}
                      />
                    )}
                  </View>
                  <View
                    testID="peek-info"
                    onLayout={(e) => setWordsHeight(Math.ceil(e.nativeEvent.layout.height))}
                    style={styles.info}
                  >
                    <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
                    <View style={styles.line}>
                      <View style={[styles.swatch, { backgroundColor: resolveColor(item.color) }]} />
                      <Text style={styles.fact} numberOfLines={2}>{`${item.color} · ${facts}`}</Text>
                    </View>
                    <View style={styles.line}>
                      <StatusBadge status={item.status} wearCount={item.wearCount} size="sm" />
                      <LocationIcon location={item.location} size={14} color={Colors.textSecondary} />
                      <Text style={styles.fact} numberOfLines={1}>{getLocationLabel(item.location)}</Text>
                    </View>
                    <Text style={styles.fact}>
                      {formatRelativeTime(item.lastWornAt) + (worn ? ` · ${formatTimes(worn)} since washing` : '')}
                    </Text>
                    {!!item.notes.trim() && <Text style={styles.notes} numberOfLines={2}>{item.notes.trim()}</Text>}
                  </View>
                </Animated.View>
              </Animated.View>
            </View>

            <Animated.View
              onLayout={(e) => setMenuHeight(Math.ceil(e.nativeEvent.layout.height))}
              style={[
                styles.menu,
                {
                  width: menuWidth,
                  opacity: grow.interpolate({ inputRange: [0, 0.12, 0.55], outputRange: [0, 0, 1], extrapolate: 'clamp' }),
                },
                menuMotion && { transform: menuMotion },
              ]}
            >
              {menu.map((entry, i) => (
                <Tap
                  key={entry.label}
                  activeOpacity={0.5}
                  onPress={() => {
                    if (closing.current) return;
                    haptics.light();
                    if (entry.after) close(entry.run);
                    else {
                      entry.run();
                      close(undefined, true);
                    }
                  }}
                  style={[styles.menuRow, i > 0 && styles.menuLine]}
                >
                  <View style={styles.menuIcon}>{entry.icon}</View>
                  <Text style={styles.menuText}>{entry.label}</Text>
                </Tap>
              ))}
            </Animated.View>
          </Animated.View>
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Too faint to see, but enough to have it drawn. */
const UNSEEN = 0.01;

/** Once what is new has been on the screen for a frame. */
const drawn = (then: () => void) => requestAnimationFrame(() => requestAnimationFrame(then));

/** Keeps the keyboard out of the small card, which is only there for show. */
const setInert = (node: unknown) => {
  if (Platform.OS === 'web' && node) (node as HTMLElement).inert = true;
};

const EDGE = 20;
const GAP = 10;
const MENU_WIDTH = 250;
const MIN_SIDEWAYS_CARD = 288;

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  dim: {
    backgroundColor: 'rgba(20, 20, 19, 0.36)',
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideways: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  slot: {
    zIndex: 1, // the menu comes out from under it
  },
  frame: {
    overflow: 'hidden',
    borderRadius: Radii.xl,
  },
  small: {
    position: 'absolute',
    top: 0,
  },
  big: {
    overflow: 'hidden',
    borderRadius: Radii.xl,
    backgroundColor: Colors.bgLayer,
  },
  picture: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgSubtle,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  badge: {
    width: '100%',
    height: '100%',
    borderWidth: 0,
  },
  info: {
    gap: 6,
    padding: Spacing.lg,
  },
  name: {
    color: Colors.textPrimary,
    fontSize: FontSize.headline,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.borderGlassBright,
  },
  fact: {
    flexShrink: 1,
    minWidth: 0,
    color: Colors.textSecondary,
    fontSize: FontSize.subhead,
  },
  notes: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    lineHeight: 18,
  },
  menu: {
    width: MENU_WIDTH,
    overflow: 'hidden',
    borderRadius: Radii.lg,
    backgroundColor: Colors.bgLayer,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 46,
    paddingHorizontal: Spacing.lg,
  },
  menuLine: {
    borderTopWidth: 1,
    borderTopColor: Colors.borderGlass,
  },
  menuIcon: {
    width: 22,
    alignItems: 'center',
  },
  menuText: {
    color: Colors.textPrimary,
    fontSize: FontSize.body,
    fontWeight: '500',
  },
});
