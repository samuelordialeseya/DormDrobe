import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWardrobe } from '../context/WardrobeContext';
import {
  Category,
  ClothingItem,
  STATUS_COLORS,
  SavedOutfit,
  formatStatusLabel,
  isIntimatesItem,
  isReadyStatus,
  isSockItem,
  isUndergarmentItem,
} from '../types/wardrobe';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import { prefersReducedMotion } from '../utils/useReducedMotion';
import { tabBarTop } from '../utils/tabBar';
import { CategoryIcon, Check, FilterFunnel, Plus, PushPin, Shuffle, X } from './AppIcons';
import IntimatesMockupBadge from './IntimatesMockupBadge';
import PressableScale from './PressableScale';
import Sheet, { SheetCloseButton, SheetHeader, SheetScrollView, SheetTextInput } from './Sheet';
import Tap from './Tap';

type Slot = 'top' | 'bottom' | 'shoes' | 'jacket' | 'accessory' | 'socks' | 'underwear';

/** In the order they change when shuffling. An outfit always has a top and a bottom. */
const SLOTS: { key: Slot; label: string; many: string; icon: Category | 'socks' }[] = [
  { key: 'top', label: 'Top', many: 'tops', icon: 'tops' },
  { key: 'bottom', label: 'Bottom', many: 'bottoms', icon: 'bottoms' },
  { key: 'shoes', label: 'Shoes', many: 'shoes', icon: 'footwear' },
  { key: 'jacket', label: 'Jacket', many: 'jackets', icon: 'outerwear' },
  { key: 'accessory', label: 'Accessory', many: 'accessories', icon: 'accessories' },
  { key: 'socks', label: 'Socks', many: 'socks', icon: 'socks' },
  { key: 'underwear', label: 'Underwear', many: 'underwear', icon: 'underwear' },
];
const slotOf = (key: Slot) => SLOTS.find((s) => s.key === key)!;
const ALWAYS: Slot[] = ['top', 'bottom'];
const SIDE: Slot[] = ['jacket', 'accessory', 'socks', 'underwear'];
const TAGS = ['Campus', 'Uniform', 'Casual', 'Friday', 'Rainy Day', 'Library'];

const GUTTER = Spacing.lg;
const GAP = 8;

/** The outfit on the board. Lives in the screen, so it is still there after a look at the Lookbook. */
export function useFit() {
  const { items, currentLocation } = useWardrobe();
  const [picked, setPicked] = useState<Partial<Record<Slot, string>>>({});
  const [kept, setKept] = useState<string[]>([]);
  const [added, setAdded] = useState<Slot[]>(['shoes']);
  const [cleanOnly, setCleanOnly] = useState(true);
  const [uniformOnly, setUniformOnly] = useState(false);

  const { choices, outfit, unclean, outerwearAsTop, allOuterwear } = useMemo(() => {
    const here = items.filter((i) => i.location === currentLocation);
    const bySlot = (list: ClothingItem[]): Record<Slot, ClothingItem[]> => ({
      top: list.filter((i) => i.category === 'tops' && (!uniformOnly || i.isUniformWhiteTee)),
      bottom: list.filter((i) => i.category === 'bottoms'),
      shoes: list.filter((i) => i.category === 'footwear' && !isSockItem(i)),
      jacket: list.filter((i) => i.category === 'outerwear'),
      accessory: list.filter((i) => i.category === 'accessories' && !isSockItem(i)),
      socks: list.filter(isSockItem),
      underwear: list.filter(isUndergarmentItem),
    });
    const choices = bySlot(cleanOnly ? here.filter((i) => isReadyStatus(i.status)) : here);
    /** What "Clean only" leaves out. */
    const unclean = bySlot(cleanOnly ? here.filter((i) => !isReadyStatus(i.status)) : []);
    // With only hoodies left, a hoodie is the top
    const allOuterwear = choices.jacket;
    const outerwearAsTop = !choices.top.length && !uniformOnly;
    const pinnedJacket =
      outerwearAsTop && added.includes('jacket')
        ? allOuterwear.find((i) => i.id === picked.jacket && kept.includes(i.id))
        : undefined;
    if (outerwearAsTop) {
      choices.top = pinnedJacket
        ? allOuterwear.filter((i) => i.id !== pinnedJacket.id)
        : allOuterwear;
    }
    const pick = (slot: Slot) => choices[slot].find((i) => i.id === picked[slot]) ?? choices[slot][0];
    const top = pick('top');
    choices.jacket = allOuterwear.filter((i) => i.id !== top?.id);
    const outfit: Partial<Record<Slot, ClothingItem>> = {};
    for (const { key } of SLOTS) if (ALWAYS.includes(key) || added.includes(key)) outfit[key] = pick(key);
    return { choices, outfit, unclean, outerwearAsTop, allOuterwear };
  }, [items, currentLocation, cleanOnly, uniformOnly, picked, added, kept]);

  return {
    choices, outfit, unclean, added, kept, cleanOnly, uniformOnly, setCleanOnly, setUniformOnly,
    choose: (slot: Slot, id: string) => setPicked((now) => ({ ...now, [slot]: id })),
    /** Returns false when nothing could change. */
    shuffle: () => {
      const next: Partial<Record<Slot, string>> = {};
      const reserved = new Set<string>();
      for (const { key } of SLOTS) {
        const now = outfit[key];
        if (now && kept.includes(now.id)) reserved.add(now.id);
      }
      for (const { key } of SLOTS) {
        const now = outfit[key];
        if (!now || kept.includes(now.id)) continue;
        const pool = (outerwearAsTop && (key === 'top' || key === 'jacket') ? allOuterwear : choices[key])
          .filter((i) => !reserved.has(i.id));
        const others = pool.filter((i) => i.id !== now.id);
        const pickNext = others.length ? others[Math.floor(Math.random() * others.length)] : undefined;
        if (pickNext) {
          next[key] = pickNext.id;
          reserved.add(pickNext.id);
        } else if (!reserved.has(now.id)) {
          reserved.add(now.id);
        }
      }
      setPicked((now) => ({ ...now, ...next }));
      return Object.keys(next).length > 0;
    },
    toggleKept: (id: string) => {
      const pinning = !kept.includes(id);
      setKept((now) => (pinning ? [...now, id] : now.filter((k) => k !== id)));
      if (pinning) {
        const slot = SLOTS.find((s) => outfit[s.key]?.id === id)?.key;
        if (slot) setPicked((now) => (now[slot] === id ? now : { ...now, [slot]: id }));
      }
    },
    add: (slot: Slot) => setAdded((now) => [...now.filter((s) => s !== slot), slot]),
    remove: (slot: Slot) => {
      const removedId = outfit[slot]?.id;
      setAdded((now) => now.filter((s) => s !== slot));
      if (removedId) setKept((now) => now.filter((k) => k !== removedId));
    },
    startOver: () => {
      setPicked({}); setKept([]); setAdded(['shoes']); setCleanOnly(true); setUniformOnly(false);
    },
  };
}
export type Fit = ReturnType<typeof useFit>;

/** Cut-out photos lie on the board as they are. Photos with a background get rounded corners. */
function Garment({ item, width, height, grow = 1 }: { item: ClothingItem; width: number; height: number; grow?: number }) {
  if (isIntimatesItem(item)) return <IntimatesMockupBadge item={item} variant="thumb" size={Math.min(width, height)} />;
  if (!item.imageUrl) {
    return (
      <View style={[styles.noPhoto, { width: Math.min(width, height * 1.2), height: height * 0.86 }]}>
        <CategoryIcon category={item.category} size={Math.min(40, height * 0.36)} color={Colors.textTertiary} />
        {height > 84 && <Text style={styles.noPhotoName} numberOfLines={2}>{item.name}</Text>}
      </View>
    );
  }
  const cutOut = /^data:image\/(png|webp)|\.(png|webp)(\?|$)/i.test(item.imageUrl);
  const side = Math.min(width, height);
  return (
    <Image
      source={{ uri: item.imageUrl }}
      resizeMode={cutOut ? 'contain' : 'cover'}
      style={cutOut ? [{ width, height: height * grow }, styles.cutOut] : { width: side * 0.94, height: side * 0.94, borderRadius: Radii.sm }}
    />
  );
}

/** `grow` lets a picture reach a little past its spot, so the clothes lie close together. */
const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * All pieces for one spot in a row: the chosen one in the middle, its neighbors peeking in from
 * the sides. The row follows the finger, and spins past a few pieces when shuffled.
 */
function Row({ slot, items, item, width, height, order, shuffles, isKept, onChoose, onOpen, onKeep }: {
  slot: Slot; items: ClothingItem[]; item: ClothingItem; width: number; height: number; order: number;
  /** Goes up with every shuffle. */
  shuffles: number;
  isKept: boolean; onChoose: (id: string) => void; onOpen: () => void; onKeep: () => void;
}) {
  const step = width * 0.54, box = width * 0.5;
  type Place = { pos: number; item: ClothingItem };
  // `pos` only counts places along the row, so nothing jumps when the middle one changes.
  // `old` is what the row is moving away from.
  const [at, setAt] = useState<Place & { old: Place | null }>({ pos: 0, item, old: null });
  const track = useRef(new Animated.Value(0)).current;

  const cell = (p: number): ClothingItem | null => {
    const { old } = at;
    const base = old && (old.pos < at.pos ? p <= old.pos : p >= old.pos) ? old : at;
    const index = items.findIndex((i) => i.id === base.item.id);
    if (p === base.pos) return items[index] ?? base.item;
    if (index < 0) return null;
    // With two pieces, going around would show the same one on both sides
    return (items.length < 3 ? items[index + p - base.pos] : items[mod(index + p - base.pos, items.length)]) ?? null;
  };

  const moveTo = (pos: number, duration: number, delay = 0) => {
    if (prefersReducedMotion()) {
      track.setValue(-pos * step);
      setAt((now) => ({ ...now, old: null }));
      return;
    }
    Animated.timing(track, { toValue: -pos * step, duration, delay, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true })
      .start(({ finished }) => finished && setAt((now) => (now.old ? { ...now, old: null } : now)));
  };

  useLayoutEffect(() => { track.setValue(-at.pos * step); }, [step]);

  // Chosen from outside: by Shuffle, in the sheet, or because the last one went to the laundry
  const seenShuffles = useRef(shuffles);
  useEffect(() => {
    const spun = seenShuffles.current !== shuffles;
    seenShuffles.current = shuffles;
    if (at.item.id === item.id) return;
    const from = items.findIndex((i) => i.id === at.item.id), to = items.findIndex((i) => i.id === item.id);
    const by = spun && items.length > 2 ? 3 : items.length === 2 && to < from ? -1 : 1;
    track.setValue(-at.pos * step);
    setAt({ pos: at.pos + by, item, old: { pos: at.pos, item: at.item } });
    moveTo(at.pos + by, spun ? 460 : 260, spun ? order * 70 : 0);
  }, [item.id]);

  const now = useRef({ at, cell, step, moveTo, onChoose });
  now.current = { at, cell, step, moveTo, onChoose };
  const start = useRef(0);
  const draggedAt = useRef(0);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      start.current = -now.current.at.pos * now.current.step;
      track.stopAnimation((value) => { start.current = value; });
    },
    onPanResponderMove: (_, g) => {
      const { at, cell } = now.current;
      draggedAt.current = Date.now();
      // At the end of the row it only gives a little
      track.setValue(start.current + (cell(at.pos + (g.dx < 0 ? 1 : -1)) ? g.dx : g.dx * 0.25));
    },
    onPanResponderRelease: (_, g) => {
      const { at, cell, step, moveTo, onChoose } = now.current;
      draggedAt.current = Date.now();
      let to = Math.max(at.pos - 2, Math.min(at.pos + 2, Math.round(-(start.current + g.dx) / step)));
      const flicked = Math.abs(g.dx) > Math.min(48, step * 0.25) || (Math.abs(g.vx) > 0.35 && Math.abs(g.dx) > 14);
      if (to === at.pos && flicked) to += g.dx < 0 ? 1 : -1;
      while (to !== at.pos && !cell(to)) to += to > at.pos ? -1 : 1;
      const next = cell(to)!;
      setAt({ pos: to, item: next, old: null });
      moveTo(to, 240);
      if (next.id !== at.item.id) onChoose(next.id);
    },
    onPanResponderTerminate: () => now.current.moveTo(now.current.at.pos, 200),
  })).current;
  /** Letting go of a drag also counts as a tap in browsers. */
  const tapped = (act: () => void) => () => { if (Date.now() - draggedAt.current > 300) act(); };
  const beside = (by: 1 | -1) => tapped(() => {
    const next = cell(at.pos + by);
    if (!next || at.old) return;
    setAt({ pos: at.pos + by, item: next, old: null });
    moveTo(at.pos + by, 260);
    onChoose(next.id);
  });

  const first = Math.min(at.pos, at.old?.pos ?? at.pos) - 2, last = Math.max(at.pos, at.old?.pos ?? at.pos) + 2;
  const { label } = slotOf(slot);
  const state = item.status === 'clean' ? '' : `, ${formatStatusLabel(item.status, item.wearCount)}`;
  return (
    <View {...pan.panHandlers} style={[styles.lane, { height }]}>
      <Animated.View
        pointerEvents="none"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.track, { left: (width - box) / 2, transform: [{ translateX: track }] }]}
      >
        {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((p) => {
          const piece = cell(p);
          if (!piece) return null;
          const between = (side: number, middle: number) => track.interpolate({
            inputRange: [-(p + 1) * step, -p * step, -(p - 1) * step], outputRange: [side, middle, side], extrapolate: 'clamp',
          });
          return (
            <Animated.View
              key={p}
              style={[styles.cell, { left: p * step, width: box, height, opacity: between(0.36, 1), transform: [{ scale: between(0.9, 1) }] }]}
            >
              <Garment item={piece} width={box} height={height} grow={slot === 'shoes' ? 1 : 1.08} />
              {piece.status !== 'clean' && (
                <Text style={[styles.status, { color: STATUS_COLORS[piece.status] }]} numberOfLines={1}>
                  {formatStatusLabel(piece.status, piece.wearCount)}
                </Text>
              )}
            </Animated.View>
          );
        })}
      </Animated.View>

      {([-1, 1] as const).map((by) => (
        <TouchableWithoutFeedback key={by} onPress={beside(by)} accessible={false} focusable={false}>
          <View aria-hidden style={[styles.beside, by < 0 ? { left: 0 } : { right: 0 }, { width: (width - box) / 2 }]} />
        </TouchableWithoutFeedback>
      ))}
      <Tap
        activeOpacity={1}
        onPress={tapped(onOpen)}
        accessibilityLabel={`${label}: ${item.name}${state}${isKept ? ', kept when shuffling' : ''}. ${items.findIndex((i) => i.id === item.id) + 1} of ${items.length}`}
        accessibilityHint="Shows your other choices"
        style={[styles.middle, { left: (width - box) / 2, width: box }]}
      />
      <Tap
        onPress={onKeep}
        accessibilityLabel={`Keep ${item.name} when shuffling`}
        accessibilityState={{ selected: isKept }}
        style={[styles.pin, { left: (width + box) / 2 - 8 }, isKept && styles.pinOn]}
      >
        <PushPin size={15} color={isKept ? '#FFFFFF' : Colors.textSecondary} weight={isKept ? 'bold' : 'regular'} />
      </Tap>
    </View>
  );
}

/** A small tile for an extra piece. It pops when the piece changes. */
function Extra({ slot, item, size, isKept, onOpen }: { slot: Slot; item?: ClothingItem; size: number; isKept: boolean; onOpen: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (prefersReducedMotion()) return;
    scale.setValue(0.8);
    Animated.timing(scale, { toValue: 1, duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }).start();
  }, [item?.id]);
  const { label, icon } = slotOf(slot);
  return (
    <Tap
      onPress={onOpen}
      accessibilityLabel={item ? `${label}: ${item.name}${isKept ? ', kept when shuffling' : ''}` : `${label}: none to wear`}
      style={[styles.tile, { width: size, height: size }]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        {item ? <Garment item={item} width={size - 8} height={size - 8} /> : (
          <View style={styles.tileNone}>
            <CategoryIcon category={icon} size={20} color={Colors.textTertiary} />
            <Text style={styles.tileText}>None</Text>
          </View>
        )}
      </Animated.View>
      {isKept && <View style={styles.tilePin}><PushPin size={10} color="#FFFFFF" weight="bold" /></View>}
    </Tap>
  );
}

interface Props {
  fit: Fit;
  onWear: (pieces: ClothingItem[]) => void;
  /** To the choice between Guided Fit and Fit Gen. */
  onClose: () => void;
  onAddClothes: () => void;
  scrollRef: React.RefObject<React.ComponentRef<typeof ScrollView> | null>;
}

/** Fit Gen: the whole outfit on one screen. Works like the outfit shufflers in other closet apps. */
export default function FitBoard({ fit, onWear, onClose, onAddClothes, scrollRef }: Props) {
  const insets = useSafeAreaInsets();
  const { items, currentLocation, getLocationLabel, savedOutfits, addSavedOutfit, showToast } = useWardrobe();
  const { choices, outfit, unclean, added, kept } = fit;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [open, setOpen] = useState<Slot | 'add' | 'filter' | 'save' | null>(null);
  const [shuffles, setShuffles] = useState(0);
  const [shownCount, setShownCount] = useState(24);
  const [name, setName] = useState('');
  const [tags, setTags] = useState<string[]>(['Campus']);
  const close = () => setOpen(null);

  const missing = SLOTS.filter((s) => !ALWAYS.includes(s.key) && !added.includes(s.key));
  const extras = SIDE.filter((s) => added.includes(s));
  const tiles = extras.length + (missing.length ? 1 : 0);
  const tileSize = Math.min(58, (size.width - GUTTER * 2 - GAP * (tiles - 1)) / Math.max(1, tiles));
  const rows = SLOTS.filter((s) => !SIDE.includes(s.key) && (ALWAYS.includes(s.key) || added.includes(s.key)));
  const shares = rows.length === 3 ? [0.38, 0.41, 0.21] : [0.46, 0.54];

  const pieces = SLOTS.map((s) => outfit[s.key]).filter((p): p is ClothingItem => !!p);

  const handleShuffle = () => {
    setShuffles((n) => n + 1);
    if (fit.shuffle()) return;
    showToast({
      message: pieces.some((p) => kept.includes(p.id))
        ? 'Nothing to change. Tap a pin to let that piece change again.'
        : 'There is only one choice for each spot here.',
      type: 'info',
    });
  };

  const handleSave = () => {
    if (!outfit.top || !outfit.bottom) {
      showToast({ message: 'Outfit needs at least a top and bottom', type: 'warning' });
      return;
    }
    setName(`Outfit #${savedOutfits.length + 1}`);
    setTags(['Campus']);
    setOpen('save');
  };

  const confirmSave = () => {
    if (!outfit.top || !outfit.bottom) return; // checked before opening
    const saved: SavedOutfit = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name.trim() || `Outfit #${savedOutfits.length + 1}`,
      topId: outfit.top.id,
      bottomId: outfit.bottom.id,
      outerwearId: outfit.jacket?.id ?? null,
      shoesId: outfit.shoes?.id ?? null,
      accessoriesId: outfit.accessory?.id ?? null,
      socksId: outfit.socks?.id ?? null,
      underwearId: outfit.underwear?.id ?? null,
      tags,
      createdAt: new Date().toISOString(),
      lastWornAt: null,
    };
    addSavedOutfit(saved);
    close();
  };

  const top = (
    <View style={styles.header}>
      <View style={styles.headerSide}>
        <Tap onPress={onClose} accessibilityLabel="Close Fit Gen" style={styles.close}>
          <X size={18} color={Colors.textPrimary} strokeWidth={2.2} />
        </Tap>
      </View>
      <View style={styles.headerMiddle}>
        <Text accessibilityRole="header" style={styles.title}>Fit Gen</Text>
        <Text
          style={[styles.place, { color: currentLocation === 'calamba_home' ? Colors.locCalamba : Colors.locBatangas }]}
          numberOfLines={1}
        >
          {getLocationLabel(currentLocation)}
        </Text>
      </View>
      <View style={[styles.headerSide, styles.headerRight]}>
        {items.length > 0 && (
          <Tap onPress={handleSave} style={styles.save}>
            <Text style={styles.saveText}>Save</Text>
          </Tap>
        )}
      </View>
    </View>
  );

  if (items.length === 0) {
    return (
      <View style={styles.fill}>
        {top}
        <View style={styles.empty}>
        <View style={styles.emptyIcon}>
          <CategoryIcon category="tops" size={40} color={Colors.textPrimary} />
        </View>
        <Text style={styles.emptyTitle}>Nothing to mix yet</Text>
        <Text style={styles.emptyText}>Add a few clothes, and Fit Gen puts outfits together from them.</Text>
        <PressableScale onPress={onAddClothes} style={[styles.button, styles.main, styles.emptyButton]}>
          <Text style={styles.mainText}>Add Clothes</Text>
        </PressableScale>
        </View>
      </View>
    );
  }

  /** What an empty spot says, and what tapping it does. */
  const nothing = (slot: Slot) => {
    const { many } = slotOf(slot);
    if (slot === 'top' && fit.uniformOnly) return { says: 'No uniform tops', offer: 'Show all tops', act: () => fit.setUniformOnly(false) };
    if (unclean[slot].length) return { says: `No clean ${many}`, offer: 'Show worn ones too', act: () => fit.setCleanOnly(false) };
    return { says: `No ${many} here`, offer: 'Add clothes', act: onAddClothes };
  };

  const slot = open && open !== 'add' && open !== 'filter' && open !== 'save' ? open : null;
  const current = slot ? outfit[slot] : undefined;
  const options = slot ? choices[slot] : [];
  const filterText = [fit.cleanOnly ? 'Clean only' : 'All clothes', fit.uniformOnly && 'uniform'].filter(Boolean).join(', ');
  const openSlot = (key: Slot) => {
    setShownCount(Math.max(24, choices[key].findIndex((i) => i.id === outfit[key]?.id) + 12));
    setOpen(key);
  };

  return (
    <View style={styles.fill}>
      {top}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarTop(insets.bottom) + 10 }]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <Tap onPress={() => setOpen('filter')} accessibilityLabel={`Filter: ${filterText}`} style={styles.filter}>
          <FilterFunnel size={13} color={Colors.textPrimary} />
          <Text style={styles.chipText}>{filterText}</Text>
        </Tap>

        <View
          style={styles.stage}
          onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) => setSize({ width: layout.width, height: layout.height })}
        >
          {size.width > 0 && (
            <View style={styles.rowsArea}>
              {rows.map(({ key, label, icon }, i) => {
                const item = outfit[key], height = size.height * shares[i];
                if (item) {
                  return (
                    <Row
                      key={key}
                      slot={key}
                      items={choices[key]}
                      item={item}
                      width={size.width}
                      height={height}
                      order={i}
                      shuffles={shuffles}
                      isKept={kept.includes(item.id)}
                      onChoose={(id) => fit.choose(key, id)}
                      onOpen={() => openSlot(key)}
                      onKeep={() => fit.toggleKept(item.id)}
                    />
                  );
                }
                const { says, offer, act } = nothing(key);
                return (
                  <View key={key} style={{ height, paddingVertical: 4, paddingHorizontal: GUTTER }}>
                    <Tap onPress={act} accessibilityLabel={`${label}: ${says}. ${offer}`} style={styles.spot}>
                      {height > 90 && <CategoryIcon category={icon} size={26} color={Colors.textTertiary} />}
                      <Text style={styles.spotText}>{says}</Text>
                      <Text style={styles.spotOffer}>{offer}</Text>
                    </Tap>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.extras}>
          {extras.map((key) => (
            <Extra key={key} slot={key} item={outfit[key]} size={tileSize} isKept={!!outfit[key] && kept.includes(outfit[key].id)} onOpen={() => openSlot(key)} />
          ))}
          {missing.length > 0 && (
            <Tap onPress={() => setOpen('add')} accessibilityLabel="Add to this outfit" style={[styles.tile, { width: tileSize, height: tileSize }]}>
              <Plus size={17} color={Colors.textPrimary} strokeWidth={2.2} />
              <Text style={styles.tileText}>Add</Text>
            </Tap>
          )}
        </View>

        <View style={styles.dock}>
          <View style={styles.shuffleWrap}>
            <PressableScale onPress={handleShuffle} scaleTo={0.95} style={[styles.button, styles.quiet]}>
              <Shuffle size={18} color={Colors.textPrimary} />
              <Text style={styles.buttonText}>Shuffle</Text>
            </PressableScale>
          </View>
          <View style={styles.mainWrap}>
            <PressableScale onPress={() => onWear(pieces)} scaleTo={0.95} style={[styles.button, styles.main]}>
              <Text style={styles.mainText}>Wear Today</Text>
            </PressableScale>
          </View>
        </View>
      </ScrollView>

      {/* All choices for one spot */}
      <Sheet
        visible={!!slot}
        onClose={close}
        label={slot ? `Choose ${slotOf(slot).many}` : 'Choose'}
        header={
          <SheetHeader
            title={slot ? (current?.name ?? slotOf(slot).label) : ''}
            subtitle={slot && (current
              ? `${slotOf(slot).label} · ${options.length === 1 ? 'your only choice here' : `${options.length} to choose from`}`
              : nothing(slot).says)}
          >
            <SheetCloseButton onPress={close} />
          </SheetHeader>
        }
      >
        {slot && (
          <SheetScrollView
            scrollEventThrottle={64}
            onScroll={({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) => {
              if (contentOffset.y + layoutMeasurement.height > contentSize.height - 400) setShownCount((n) => (n < options.length ? n + 24 : n));
            }}
            contentContainerStyle={{ paddingHorizontal: Spacing.xl, paddingBottom: insets.bottom + Spacing.xl }}
          >
            <View style={styles.choiceActions}>
              {current && (
                <Tap
                  onPress={() => fit.toggleKept(current.id)}
                  accessibilityState={{ selected: kept.includes(current.id) }}
                  style={[styles.chip, kept.includes(current.id) && styles.chipOn]}
                >
                  <PushPin size={14} color={kept.includes(current.id) ? '#FFFFFF' : Colors.textPrimary} weight="bold" />
                  <Text style={[styles.chipText, kept.includes(current.id) && styles.chipTextOn]}>Keep when shuffling</Text>
                </Tap>
              )}
              {!current && (
                <Tap onPress={() => { nothing(slot).act(); close(); }} style={styles.chip}>
                  <Text style={styles.chipText}>{nothing(slot).offer}</Text>
                </Tap>
              )}
              {!ALWAYS.includes(slot) && (
                <Tap onPress={() => { fit.remove(slot); close(); }} style={styles.chip}>
                  <X size={13} color={Colors.textPrimary} strokeWidth={2.4} />
                  <Text style={styles.chipText}>Remove</Text>
                </Tap>
              )}
            </View>
            <View style={styles.grid}>
              {options.slice(0, shownCount).map((option) => {
                const on = option.id === current?.id;
                return (
                  <Tap
                    key={option.id}
                    onPress={() => { fit.choose(slot, option.id); close(); }}
                    accessibilityState={{ selected: on }}
                    style={[styles.choice, on && styles.choiceOn]}
                  >
                    <View style={styles.choicePhoto}>
                      <Garment item={option} width={84} height={84} />
                    </View>
                    <Text style={styles.choiceName} numberOfLines={2}>{option.name}</Text>
                    {option.status !== 'clean' && (
                      <Text style={[styles.choiceStatus, { color: STATUS_COLORS[option.status] }]}>
                        {formatStatusLabel(option.status, option.wearCount)}
                      </Text>
                    )}
                  </Tap>
                );
              })}
            </View>
          </SheetScrollView>
        )}
      </Sheet>

      <Sheet
        visible={open === 'add'}
        onClose={close}
        label="Add to this outfit"
        header={<SheetHeader title="Add to this outfit"><SheetCloseButton onPress={close} /></SheetHeader>}
      >
        <SheetScrollView contentContainerStyle={{ paddingHorizontal: Spacing.xl, paddingBottom: insets.bottom + Spacing.xl }}>
          <View style={styles.rows}>
            {missing.map(({ key, label, icon }, i) => (
              <Tap key={key} onPress={() => { fit.add(key); close(); }} style={[styles.row, i > 0 && styles.rowLine]}>
                <CategoryIcon category={icon} size={22} color={Colors.textPrimary} />
                <Text style={styles.rowTitle}>{label}</Text>
                <Text style={styles.rowNote}>{choices[key].length ? `${choices[key].length} to choose from` : unclean[key].length ? 'None clean' : 'None here'}</Text>
                <Plus size={16} color={Colors.textSecondary} strokeWidth={2.2} />
              </Tap>
            ))}
          </View>
        </SheetScrollView>
      </Sheet>

      <Sheet
        visible={open === 'filter'}
        onClose={close}
        label="Filter"
        header={<SheetHeader title="Filter"><SheetCloseButton onPress={close} /></SheetHeader>}
      >
        <SheetScrollView contentContainerStyle={{ paddingHorizontal: Spacing.xl, paddingBottom: insets.bottom + Spacing.xl }}>
          <View style={styles.rows}>
            {[
              { title: 'Clean only', note: 'Leaves out worn, laundry and misplaced clothes', on: fit.cleanOnly, set: fit.setCleanOnly },
              { title: 'Uniform tops only', note: 'Tops tagged as school uniform', on: fit.uniformOnly, set: fit.setUniformOnly },
            ].map(({ title, note, on, set }, i) => (
              <Tap
                key={title}
                onPress={() => set(!on)}
                accessibilityRole="switch"
                accessibilityLabel={title}
                accessibilityState={{ checked: on }}
                style={[styles.row, i > 0 && styles.rowLine]}
              >
                <View style={styles.fill}>
                  <Text style={styles.rowTitle}>{title}</Text>
                  <Text style={styles.rowNote}>{note}</Text>
                </View>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
                </View>
              </Tap>
            ))}
          </View>
          <Tap onPress={() => { fit.startOver(); close(); }} style={[styles.chip, styles.startOver]}>
            <Text style={styles.chipText}>Start over</Text>
          </Tap>
        </SheetScrollView>
      </Sheet>

      <Sheet
        visible={open === 'save'}
        typing
        onClose={close}
        label="Save to Lookbook"
        header={<SheetHeader title="Save to Lookbook"><SheetCloseButton onPress={close} /></SheetHeader>}
      >
        <SheetScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: Spacing.xl, paddingBottom: insets.bottom + Spacing.xl }}
        >
          <Text style={styles.fieldLabel}>OUTFIT NAME</Text>
          <SheetTextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            accessibilityLabel="Outfit name"
            placeholder="e.g. Wednesday Lab Outfit, Uniqlo Monday"
            placeholderTextColor={Colors.textTertiary}
          />
          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>TAGS</Text>
          <View style={styles.tags}>
            {TAGS.map((tag) => {
              const on = tags.includes(tag);
              return (
                <Tap
                  key={tag}
                  onPress={() => setTags((now) => (on ? now.filter((t) => t !== tag) : [...now, tag]))}
                  accessibilityState={{ selected: on }}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{tag}</Text>
                </Tap>
              );
            })}
          </View>
          <PressableScale onPress={confirmSave} style={[styles.button, styles.main, { marginTop: 18 }]}>
            <Text style={styles.mainText}>Save Outfit</Text>
          </PressableScale>
        </SheetScrollView>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  headerSide: { width: 72 },
  headerRight: { alignItems: 'flex-end' },
  headerMiddle: { flex: 1, alignItems: 'center' },
  title: { fontSize: FontSize.headline, fontWeight: '700', color: Colors.textPrimary, letterSpacing: -0.3 },
  place: { fontSize: FontSize.footnote, fontWeight: '600', marginTop: 1 },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.bgLayer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  save: { height: 40, paddingHorizontal: Spacing.lg, borderRadius: Radii.pill, backgroundColor: Colors.bgLayer, justifyContent: 'center' },
  saveText: { fontSize: FontSize.callout, fontWeight: '700', color: Colors.textPrimary },
  scroll: { flexGrow: 1 },
  filter: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: GUTTER,
    marginTop: Spacing.xs,
    marginBottom: Spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.borderGlassBright,
  },
  stage: { flex: 1, minHeight: 230, overflow: 'hidden' },
  rowsArea: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  lane: {
    // The page keeps up-and-down scrolling, the row gets sideways
    ...Platform.select({ web: { touchAction: 'pan-y', userSelect: 'none' } as any, default: {} }),
  },
  track: { position: 'absolute', top: 0, bottom: 0 },
  cell: { position: 'absolute', top: 0, alignItems: 'center', justifyContent: 'center' },
  middle: { position: 'absolute', top: 5, bottom: 5, borderRadius: Radii.md }, // room for the focus outline
  beside: { position: 'absolute', top: 0, bottom: 0 },
  cutOut: Platform.select({ web: { filter: 'drop-shadow(0px 5px 7px rgba(20, 20, 19, 0.16))' } as any, default: {} }),
  noPhoto: {
    borderRadius: Radii.md,
    backgroundColor: Colors.bgLayer,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 6,
  },
  noPhotoName: { fontSize: FontSize.footnote, fontWeight: '600', color: Colors.textSecondary, textAlign: 'center' },
  status: {
    position: 'absolute',
    bottom: 2,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    overflow: 'hidden',
    backgroundColor: Colors.bgLayer,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    fontSize: FontSize.caption,
    fontWeight: '700',
  },
  pin: {
    position: 'absolute',
    top: 4,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.bgLayer,
    borderWidth: 1,
    borderColor: Colors.borderGlassBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinOn: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  spot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.borderGlassBright,
  },
  spotText: { fontSize: FontSize.callout, fontWeight: '600', color: Colors.textPrimary, textAlign: 'center' },
  spotOffer: { fontSize: FontSize.footnote, fontWeight: '600', color: Colors.textSecondary, textAlign: 'center' },
  extras: { flexDirection: 'row', justifyContent: 'center', gap: GAP, paddingHorizontal: GUTTER, marginTop: Spacing.sm },
  tile: { borderRadius: Radii.md, backgroundColor: Colors.bgLayer, alignItems: 'center', justifyContent: 'center' },
  tileNone: { alignItems: 'center' },
  tileText: { fontSize: FontSize.caption, fontWeight: '700', color: Colors.textSecondary },
  tilePin: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dock: { flexDirection: 'row', gap: GAP, paddingHorizontal: GUTTER, marginTop: Spacing.md },
  button: {
    height: 50,
    borderRadius: Radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: Spacing.sm,
  },
  quiet: { backgroundColor: Colors.bgLayer, borderWidth: 1, borderColor: Colors.borderGlassBright },
  shuffleWrap: { flex: 1 },
  mainWrap: { flex: 1.2 },
  main: { backgroundColor: Colors.accent },
  buttonText: { fontSize: FontSize.body, fontWeight: '700', color: Colors.textPrimary },
  mainText: { fontSize: FontSize.body, fontWeight: '700', color: '#FFFFFF' },
  choiceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingVertical: Spacing.xs, marginBottom: Spacing.md },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    backgroundColor: Colors.bgLayer,
    borderWidth: 1,
    borderColor: Colors.borderGlassBright,
  },
  chipOn: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  chipText: { fontSize: FontSize.footnote, fontWeight: '600', color: Colors.textPrimary },
  chipTextOn: { color: '#FFFFFF' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  choice: {
    width: '31.3%',
    backgroundColor: Colors.bgLayer,
    borderRadius: Radii.md,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: Spacing.sm,
  },
  choiceOn: { borderColor: Colors.accent },
  choicePhoto: { height: 92, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  choiceName: { marginTop: 4, fontSize: FontSize.footnote, fontWeight: '600', color: Colors.textPrimary, textAlign: 'center' },
  choiceStatus: { fontSize: FontSize.caption, fontWeight: '600', textAlign: 'center' },
  rows: { backgroundColor: Colors.bgLayer, borderRadius: Radii.lg, paddingHorizontal: Spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 58, paddingVertical: Spacing.sm },
  rowLine: { borderTopWidth: 1, borderTopColor: Colors.borderGlass },
  rowTitle: { flexGrow: 1, fontSize: FontSize.body, fontWeight: '600', color: Colors.textPrimary },
  rowNote: { fontSize: FontSize.subhead, color: Colors.textTertiary },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: Colors.textInactive,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  startOver: { alignSelf: 'center', marginTop: Spacing.lg },
  fieldLabel: { fontSize: FontSize.caption, fontWeight: '700', color: Colors.textTertiary, letterSpacing: 0.8, marginBottom: 8 },
  input: {
    backgroundColor: Colors.bgLayer,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: FontSize.body, // smaller makes iPhones zoom in on focus
    color: Colors.textPrimary,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 14 }, // keeps the 44px tap areas of two rows apart
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.xxl, paddingBottom: 90 },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.bgLayer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  emptyTitle: { fontSize: FontSize.headline, fontWeight: '700', color: Colors.textPrimary },
  emptyText: { fontSize: FontSize.subhead, lineHeight: 19, color: Colors.textTertiary, textAlign: 'center' },
  emptyButton: { marginTop: Spacing.sm, paddingHorizontal: Spacing.xxl },
});
