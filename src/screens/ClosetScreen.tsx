import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Keyboard,
  LayoutAnimation,
  Platform,
  UIManager,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Animated,
  useWindowDimensions,
} from 'react-native';
import Tap from '../components/Tap';
import { prefersReducedMotion } from '../utils/useReducedMotion';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { useWardrobe } from '../context/WardrobeContext';
import { useScrollToTopOnTab } from '../utils/tabs';
import type { ClosetReveal } from '../utils/destinations';
import ClothingCard from '../components/ClothingCard';
import FadeSlideIn from '../components/FadeSlideIn';
import PressableScale from '../components/PressableScale';
import LiquidGlassLocationSwitch from '../components/LiquidGlassLocationSwitch';
import ScreenHeader from '../components/ScreenHeader';
import GarmentDetailSheet from '../components/GarmentDetailSheet';
import GarmentPeek, { Peek } from '../components/GarmentPeek';
import Sheet, { SheetCloseButton, SheetHeader, SheetScrollView } from '../components/Sheet';
import { useUnpackFlow } from '../components/UnpackPromptModal';
import {
  Category,
  ClosetSubTab,
  ClothingItem,
  CATEGORY_LABELS,
  isDirtyStatus,
} from '../types/wardrobe';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import {
  Plus,
  Search,
  SlidersHorizontal,
  X,
  Shirt,
  CategoryIcon,
  Luggage,
  Waves,
  Check,
} from '../components/AppIcons';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Tap the active chip again to clear it, so there is no separate "All Types" chip.
const CATEGORY_OPTIONS: Category[] = [
  'tops',
  'bottoms',
  'outerwear',
  'footwear',
  'underwear',
  'accessories',
];

const ZONES: { key: ClosetSubTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'clean', label: 'Clean' },
  { key: 'laundry', label: 'Laundry' },
  { key: 'bag', label: 'In Bag' },
];

/** Round icon button. One may be `primary`; `badge` marks filters that are on. */
function IconButton({
  label,
  onPress,
  icon,
  primary = false,
  active = false,
  badge = false,
}: {
  label: string;
  onPress: () => void;
  icon: (color: string) => React.ReactNode;
  primary?: boolean;
  active?: boolean;
  badge?: boolean;
}) {
  const filled = primary || active;
  return (
    <Tap
      activeOpacity={0.7}
      onPress={onPress}
      style={[styles.iconBtn, filled && styles.iconBtnFilled]}
      accessibilityLabel={label}
    >
      {icon(filled ? '#FFFFFF' : Colors.textPrimary)}
      {badge && <View style={styles.badge} />}
    </Tap>
  );
}

export default function ClosetScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const {
    items,
    currentLocation,
    setCurrentLocation,
    closetTab,
    setClosetTab,
    searchQuery,
    setSearchQuery,
    loading,
    getLocationLabel,
    batchSetStatusByIds,
    showToast,
  } = useWardrobe();
  const { requestUnpack, unpackModal } = useUnpackFlow();

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useScrollToTopOnTab(scrollRef);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [uniformOnly, setUniformOnly] = useState(false);
  const [showAllPlaces, setShowAllPlaces] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const openPeek = useRef<(peek: Peek) => void>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchInputRef = useRef<any>(null);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) ?? null,
    [items, selectedItemId]
  );

  const place = getLocationLabel(currentLocation);

  // Handle incoming route params (e.g. from Home's openZone or category breakdown)
  useEffect(() => {
    if (route.params?.zone) {
      setClosetTab(route.params.zone);
    }
    if (route.params?.category !== undefined) {
      setSelectedCategory(route.params.category);
      setUniformOnly(false);
    }
    if (route.params?.zone || route.params?.category !== undefined) {
      navigation.setParams({ zone: undefined, category: undefined });
    }
  }, [route.params?.zone, route.params?.category]);

  // A tapped message leads to a piece, or to the tab its pieces are in
  const reveal: ClosetReveal | undefined = route.params?.reveal;
  useEffect(() => {
    if (!reveal) return;
    if (reveal.itemId) {
      if (items.some((it) => it.id === reveal.itemId)) setSelectedItemId(reveal.itemId);
    } else {
      // Nothing may hide the pieces: not a search, a filter, or being at the other place
      setClosetTab(reveal.zone ?? 'all');
      setSearchQuery('');
      setIsSearchOpen(false);
      setSelectedCategory(null);
      setUniformOnly(false);
      setShowAllPlaces(
        items.some(
          (it) =>
            reveal.ids?.includes(it.id) &&
            it.location !== currentLocation &&
            it.location !== 'in_transit_bag',
        ),
      );
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    navigation.setParams({ reveal: undefined });
  }, [reveal]);

  // Leaving the tab ends "all places", so coming back (e.g. from a Home shortcut) lands on "this closet"
  useFocusEffect(useCallback(() => () => setShowAllPlaces(false), []));

  // ── Smooth Sliding Tab Indicator Physics (Zero Latency) ─────────
  const { width: windowWidth } = useWindowDimensions();
  const screenWidth = Math.min(windowWidth, 390);
  const [rowWidth, setRowWidth] = useState(screenWidth);

  const innerWidth = Math.max(120, rowWidth - Spacing.lg * 2);
  const tabWidth = innerWidth / ZONES.length;

  const getIndicatorX = useCallback(
    (idx: number) => {
      const safeIdx = Math.max(0, Math.min(idx, ZONES.length - 1));
      return Spacing.lg + safeIdx * tabWidth;
    },
    [tabWidth],
  );

  const activeZoneIndex = Math.max(0, ZONES.findIndex((z) => z.key === closetTab));
  const indicatorAnim = useRef(new Animated.Value(getIndicatorX(activeZoneIndex))).current;

  useEffect(() => {
    const targetIdx = Math.max(0, ZONES.findIndex((z) => z.key === closetTab));
    const targetX = getIndicatorX(targetIdx);
    if (prefersReducedMotion()) {
      indicatorAnim.setValue(targetX);
      return;
    }

    Animated.spring(indicatorAnim, {
      toValue: targetX,
      tension: 340,
      friction: 28,
      useNativeDriver: true,
    }).start();
  }, [closetTab, getIndicatorX]);

  // ── Zones ────────────────────────────────────────────────────────
  const zoneItems = useMemo(() => {
    const here = items.filter(
      (it) =>
        it.location !== 'in_transit_bag' &&
        (showAllPlaces || it.location === currentLocation),
    );
    const bag = items.filter((it) => it.location === 'in_transit_bag');
    const all = showAllPlaces
      ? items
      : items.filter(
          (it) => it.location === currentLocation || it.location === 'in_transit_bag',
        );

    return {
      all,
      clean: here.filter((it) => !isDirtyStatus(it.status)),
      laundry: here.filter((it) => isDirtyStatus(it.status)),
      bag,
    };
  }, [items, currentLocation, showAllPlaces]);

  const query = searchQuery.trim().toLowerCase();
  const hasActiveFilters = !!selectedCategory || uniformOnly || query.length > 0;

  const matchesFilters = useCallback(
    (it: ClothingItem) => {
      if (selectedCategory && it.category !== selectedCategory) return false;
      if (uniformOnly && !it.isUniformWhiteTee) return false;
      if (query) {
        const hit =
          it.name.toLowerCase().includes(query) ||
          (it.brand?.toLowerCase().includes(query) ?? false) ||
          it.color.toLowerCase().includes(query) ||
          it.notes.toLowerCase().includes(query);
        if (!hit) return false;
      }
      return true;
    },
    [selectedCategory, uniformOnly, query],
  );

  const displayed = useMemo(() => {
    const list = zoneItems[closetTab].filter(matchesFilters);
    if (closetTab === 'laundry') {
      // Worn first, then what's already in the laundry
      return [...list].sort(
        (a, b) => Number(a.status !== 'worn') - Number(b.status !== 'worn'),
      );
    }
    if (closetTab === 'all') {
      // Clean first, then worn, then laundry, then other
      return [...list].sort((a, b) => {
        const order: Record<string, number> = {
          clean: 0,
          worn: 1,
          in_laundry: 2,
          drying: 3,
          misplaced: 4,
        };
        return (order[a.status] ?? 5) - (order[b.status] ?? 5);
      });
    }
    return list;
  }, [zoneItems, closetTab, matchesFilters]);

  // Drawing every card at once makes a big wardrobe slow to open, so start with
  // about two screens' worth and add more as the end of the list comes near.
  const firstCards = Math.ceil(useWindowDimensions().height / 40);
  const [cardLimit, setCardLimit] = useState(firstCards);
  useEffect(() => setCardLimit(firstCards), [
    firstCards, closetTab, currentLocation, showAllPlaces, selectedCategory, uniformOnly, searchQuery,
  ]);
  const showMoreCards = ({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (cardLimit < displayed.length && contentOffset.y + layoutMeasurement.height * 3 > contentSize.height) {
      setCardLimit(cardLimit + firstCards);
    }
  };

  const wornDisplayed = displayed.filter((it) => it.status === 'worn');
  const bagDirtyCount = zoneItems.bag.filter((it) => isDirtyStatus(it.status)).length;

  // ── Laundry batch actions (apply to what's currently listed) ─────
  const handleWornToLaundry = () => {
    if (wornDisplayed.length === 0) {
      showToast({ message: 'No worn clothes to move right now', type: 'info' });
      return;
    }
    const n = wornDisplayed.length;
    batchSetStatusByIds(
      wornDisplayed.map((it) => it.id),
      'in_laundry',
      `Moved ${n} worn item${n > 1 ? 's' : ''} to Laundry`,
    );
  };

  const handleWashAll = () => {
    if (displayed.length === 0) {
      showToast({ message: 'Nothing to wash right now', type: 'info' });
      return;
    }
    const n = displayed.length;
    batchSetStatusByIds(
      displayed.map((it) => it.id),
      'clean',
      `Marked ${n} item${n > 1 ? 's' : ''} Clean & Ready`,
    );
  };

  const switchZone = (zone: ClosetSubTab) => {
    if (zone === closetTab) return;
    setClosetTab(zone);
  };

  const resetFilters = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSearchQuery('');
    setIsSearchOpen(false);
    setSelectedCategory(null);
    setUniformOnly(false);
  };

  // What is narrowing the list right now, each with its own way out
  const activeFilters = [
    selectedCategory && { label: CATEGORY_LABELS[selectedCategory], clear: () => setSelectedCategory(null) },
    uniformOnly && { label: 'School uniform', clear: () => setUniformOnly(false) },
    showAllPlaces && closetTab !== 'bag' && { label: 'All places', clear: () => setShowAllPlaces(false) },
  ].filter((f) => !!f);

  const toggleSearch = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (isSearchOpen || searchQuery.length > 0) {
      setSearchQuery('');
      setIsSearchOpen(false);
    } else {
      setIsSearchOpen(true);
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  };

  // ── Loading ──────────────────────────────────────────────────────
  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color={Colors.textSecondary} style={{ marginTop: 120 }} />
      </View>
    );
  }

  // ── Normal closet ────────────────────────────────────────────────
  const hideLocationBadge = closetTab === 'bag' || (!showAllPlaces && closetTab !== 'all');
  const showSearchBar = isSearchOpen || searchQuery.length > 0;

  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView
          ref={scrollRef}
          stickyHeaderIndices={[1]}
          onScroll={showMoreCards}
          scrollEventThrottle={64}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 90, 130) }}
        >
          {/* Child [0]: Collapsible top area (title, then place, search and filter) */}
          <View style={styles.topScrollableHeader}>
            <ScreenHeader
              title="My Closet"
              place={currentLocation}
              inset={Spacing.lg}
              subtitle={
                showAllPlaces
                  ? `${items.length} pieces across all places`
                  : zoneItems.bag.length > 0
                  ? `${zoneItems.all.length - zoneItems.bag.length} at ${place} · ${zoneItems.bag.length} in bag`
                  : `${zoneItems.all.length} pieces at ${place}`
              }
              trailing={
                <>
                  <IconButton
                    label="Pack bag"
                    onPress={() => navigation.navigate('Pack')}
                    icon={(color) => <Luggage size={19} color={color} weight="regular" />}
                  />
                  <IconButton
                    label="Add clothing"
                    primary
                    onPress={() => navigation.navigate('Add')}
                    icon={(color) => <Plus size={18} color={color} weight="bold" />}
                  />
                </>
              }
            >
              <View style={styles.toolRow}>
                <LiquidGlassLocationSwitch
                  currentLocation={currentLocation}
                  onChange={setCurrentLocation}
                  style={styles.placeSwitch}
                />
                <IconButton
                  label={showSearchBar ? 'Close search' : 'Search closet'}
                  active={showSearchBar}
                  onPress={toggleSearch}
                  icon={(color) => <Search size={18} color={color} weight="regular" />}
                />
                <IconButton
                  label={activeFilters.length ? `Filter, ${activeFilters.length} on` : 'Filter'}
                  badge={activeFilters.length > 0}
                  onPress={() => setFiltersOpen(true)}
                  icon={(color) => <SlidersHorizontal size={19} color={color} weight="regular" />}
                />
              </View>
            </ScreenHeader>
          </View>

          {/* Child [1]: Sticky filter bar (zone tabs, then search and active filters while in use) */}
          <View style={styles.stickyBar}>
            {/* Zone tabs: plain words, with a pill that slides to the current one */}
            <View
              style={styles.zoneRow}
              accessibilityRole="tablist"
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                if (w > 0 && Math.abs(w - rowWidth) > 1) {
                  setRowWidth(w);
                }
              }}
            >
              <Animated.View
                style={[styles.zonePill, { width: tabWidth, transform: [{ translateX: indicatorAnim }] }]}
                pointerEvents="none"
              />
              {ZONES.map((z) => {
                const active = z.key === closetTab;
                const count = zoneItems[z.key].length;
                return (
                  <Tap
                    key={z.key}
                    activeOpacity={0.7}
                    delayPressIn={0}
                    onPress={() => switchZone(z.key)}
                    style={styles.zoneTab}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.zoneLabel, active && styles.zoneLabelActive]}
                      numberOfLines={1}
                    >
                      {z.label}
                      {count > 0 ? (
                        <Text style={[styles.zoneCount, active && styles.zoneCountActive]}>
                          {` ${count}`}
                        </Text>
                      ) : null}
                    </Text>
                  </Tap>
                );
              })}
            </View>

            {/* Search input: only while open or a query is active */}
            {showSearchBar && (
              <View style={styles.searchRow}>
                <View style={styles.searchWrap}>
                  <Search
                    size={15}
                    color={Colors.textTertiary}
                    strokeWidth={2}
                    style={{ marginRight: 7 }}
                  />
                  <TextInput
                    ref={searchInputRef}
                    style={styles.searchInput}
                    placeholder="Search by name, brand, color…"
                    placeholderTextColor={Colors.textTertiary}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    accessibilityLabel="Search closet"
                    autoCorrect={false}
                  />
                  <Tap
                    onPress={() => {
                      if (searchQuery.length > 0) {
                        setSearchQuery('');
                      } else {
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        setIsSearchOpen(false);
                      }
                    }}
                    style={styles.clearBtn}
                    accessibilityLabel={searchQuery.length > 0 ? 'Clear search text' : 'Close search'}
                  >
                    <X size={14} color={Colors.textTertiary} strokeWidth={2.2} />
                  </Tap>
                </View>
              </View>
            )}

            {activeFilters.length > 0 && (
              <View style={styles.activeRow}>
                {activeFilters.map((f) => (
                  <Tap
                    key={f.label}
                    onPress={f.clear}
                    activeOpacity={0.7}
                    style={styles.activeChip}
                    accessibilityLabel={`Remove filter ${f.label}`}
                  >
                    <Text style={styles.activeChipText}>{f.label}</Text>
                    <X size={12} color={Colors.textSecondary} weight="bold" />
                  </Tap>
                ))}
              </View>
            )}
          </View>

          {/* Child [2]: Clothes List or Empty State */}
          <View style={styles.list}>
            {/* Zone-specific quick actions (above the list, scrolls naturally with content) */}
            {closetTab === 'laundry' && zoneItems.laundry.length > 0 && (
              <View style={styles.actionBar}>
                <View style={styles.actionBarRow}>
                  <PressableScale
                    onPress={handleWornToLaundry}
                    scaleTo={0.95}
                    style={styles.actionBtnWrap}
                  >
                    <View
                      style={[
                        styles.actionBtn,
                        styles.actionBtnLaundry,
                        wornDisplayed.length === 0 && styles.actionBtnIdle,
                      ]}
                    >
                      <Waves size={14} color="#FFFFFF" weight="regular" />
                      <Text style={[styles.actionBtnText, { color: '#FFFFFF' }]} numberOfLines={1}>
                        Worn → Laundry ({wornDisplayed.length})
                      </Text>
                    </View>
                  </PressableScale>
                  <PressableScale
                    onPress={handleWashAll}
                    scaleTo={0.95}
                    style={styles.actionBtnWrap}
                  >
                    <View
                      style={[
                        styles.actionBtn,
                        styles.actionBtnClean,
                        displayed.length === 0 && styles.actionBtnIdle,
                      ]}
                    >
                      <Check size={13} color="#FFFFFF" strokeWidth={2.6} />
                      <Text style={[styles.actionBtnText, { color: '#FFFFFF' }]} numberOfLines={1}>
                        Wash all → Clean ({displayed.length})
                      </Text>
                    </View>
                  </PressableScale>
                </View>
              </View>
            )}

            {closetTab === 'bag' && zoneItems.bag.length > 0 && (
              <View style={styles.actionBar}>
                <PressableScale onPress={requestUnpack} scaleTo={0.97}>
                  <View style={styles.unpackBtn}>
                    <Luggage size={16} color="#FFFFFF" strokeWidth={2.2} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.unpackBtnText}>Unpack to {place}</Text>
                      <Text style={styles.unpackBtnSub}>
                        {zoneItems.bag.length - bagDirtyCount} clean · {bagDirtyCount} dirty
                      </Text>
                    </View>
                  </View>
                </PressableScale>
              </View>
            )}
            {displayed.length > 0 ? (
              displayed.slice(0, cardLimit).map((item, index) => (
                <ClothingCard
                  large
                  key={item.id}
                  item={item}
                  delay={Math.min(index * 25, 160)}
                  onPress={() => setSelectedItemId(item.id)}
                  onHold={(from) => {
                    Keyboard.dismiss(); // from a search, it would cover the menu
                    openPeek.current?.({ item, from, card: { showQuickAction: closetTab !== 'bag', hideLocation: hideLocationBadge } });
                  }}
                  showQuickAction={closetTab !== 'bag'}
                  hideLocation={hideLocationBadge}
                />
              ))
            ) : (
              <FadeSlideIn delay={120}>
                <View style={styles.empty}>
                  <View style={styles.emptyIconBox}>
                    {items.length === 0 ? (
                      <Shirt size={44} color={Colors.accent} strokeWidth={1.6} />
                    ) : closetTab === 'bag' ? (
                      <Luggage size={44} color={Colors.textTertiary} strokeWidth={1.4} />
                    ) : closetTab === 'laundry' ? (
                      <Waves size={44} color={Colors.textTertiary} strokeWidth={1.4} />
                    ) : (
                      <Shirt size={44} color={Colors.textTertiary} strokeWidth={1.4} />
                    )}
                  </View>

                  {items.length === 0 ? (
                    <>
                      <Text style={styles.emptyTitle}>Your closet is empty</Text>
                      <Text style={styles.emptyText}>
                        Start cataloging your clothes to build outfits and pack smart between locations.
                      </Text>
                      <PressableScale
                        onPress={() => navigation.navigate('Add')}
                        scaleTo={0.94}
                        style={[styles.emptyBtn, { backgroundColor: Colors.accent }]}
                      >
                        <Text style={[styles.emptyBtnText, { color: '#FFFFFF' }]}>
                          + Add Your First Clothes
                        </Text>
                      </PressableScale>
                    </>
                  ) : hasActiveFilters ? (
                    <>
                      <Text style={styles.emptyTitle}>No matches</Text>
                      <Text style={styles.emptyText}>Nothing here fits your search or filters</Text>
                      <PressableScale onPress={resetFilters} scaleTo={0.94} style={styles.emptyBtn}>
                        <Text style={styles.emptyBtnText}>Reset filters</Text>
                      </PressableScale>
                    </>
                  ) : closetTab === 'bag' ? (
                    <>
                      <Text style={styles.emptyTitle}>Your bag is empty</Text>
                      <Text style={styles.emptyText}>Pack what you're bringing for the trip</Text>
                      <PressableScale
                        onPress={() => navigation.navigate('Pack')}
                        scaleTo={0.94}
                        style={styles.emptyBtn}
                      >
                        <Text style={styles.emptyBtnText}>Pack Bag</Text>
                      </PressableScale>
                    </>
                  ) : closetTab === 'laundry' ? (
                    <>
                      <Text style={styles.emptyTitle}>Laundry basket is empty</Text>
                      <Text style={styles.emptyText}>
                        Nothing worn or waiting to be washed {showAllPlaces ? '' : `at ${place}`}
                      </Text>
                    </>
                  ) : closetTab === 'clean' ? (
                    <>
                      <Text style={styles.emptyTitle}>No clean clothes here</Text>
                      <Text style={styles.emptyText}>
                        {showAllPlaces
                          ? 'Nothing is clean right now'
                          : `Nothing clean at ${place} right now`}
                      </Text>
                      {zoneItems.laundry.length > 0 && (
                        <PressableScale
                          onPress={() => switchZone('laundry')}
                          scaleTo={0.94}
                          style={styles.emptyBtn}
                        >
                          <Text style={styles.emptyBtnText}>
                            See laundry ({zoneItems.laundry.length})
                          </Text>
                        </PressableScale>
                      )}
                    </>
                  ) : (
                    <>
                      <Text style={styles.emptyTitle}>No clothes found</Text>
                      <Text style={styles.emptyText}>
                        {showAllPlaces ? 'No clothes in your wardrobe' : `No clothes at ${place}`}
                      </Text>
                    </>
                  )}
                </View>
              </FadeSlideIn>
            )}
          </View>
        </ScrollView>

        <GarmentPeek
          ref={openPeek}
          onDetails={(it) => setSelectedItemId(it.id)}
          onEdit={(it) => navigation.navigate('Add', { editItem: it })}
        />

        {/* Interactive Garment Detail Bottom Sheet */}
        <GarmentDetailSheet
          item={selectedItem}
          visible={!!selectedItem}
          onClose={() => setSelectedItemId(null)}
          onEdit={(it) => {
            setSelectedItemId(null);
            navigation.navigate('Add', { editItem: it });
          }}
        />

        <Sheet
          visible={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          label="Filter"
          header={
            <SheetHeader title="Filter">
              <SheetCloseButton onPress={() => setFiltersOpen(false)} />
            </SheetHeader>
          }
        >
          <SheetScrollView contentContainerStyle={[styles.filterBody, { paddingBottom: insets.bottom + Spacing.xl }]}>
            <View style={styles.typeGrid}>
              {CATEGORY_OPTIONS.map((cat) => {
                const active = cat === selectedCategory;
                return (
                  <Tap
                    key={cat}
                    activeOpacity={0.75}
                    onPress={() => setSelectedCategory(active ? null : cat)}
                    style={[styles.typeTile, active && styles.typeTileActive]}
                    accessibilityState={{ selected: active }}
                  >
                    <CategoryIcon category={cat} size={22} color={active ? '#FFFFFF' : Colors.textPrimary} weight="regular" />
                    <Text style={[styles.typeText, active && styles.typeTextActive]} numberOfLines={1}>
                      {CATEGORY_LABELS[cat]}
                    </Text>
                  </Tap>
                );
              })}
            </View>
            <View style={styles.switchGroup}>
              {[
                { label: 'School uniform only', on: uniformOnly, set: setUniformOnly },
                { label: 'Show all places', on: showAllPlaces, set: setShowAllPlaces },
              ].map(({ label, on, set }, i) => (
                <Tap
                  key={label}
                  activeOpacity={0.7}
                  onPress={() => set(!on)}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={label}
                  style={[styles.switchRow, i > 0 && styles.switchRowNext]}
                >
                  <Text style={styles.switchText}>{label}</Text>
                  <View style={[styles.track, on && styles.trackOn]}>
                    <View style={[styles.knob, on && styles.knobOn]} />
                  </View>
                </Tap>
              ))}
            </View>
            <View style={styles.filterFooter}>
              {activeFilters.length > 0 && (
                <PressableScale
                  onPress={() => {
                    setSelectedCategory(null);
                    setUniformOnly(false);
                    setShowAllPlaces(false);
                  }}
                  style={styles.filterClear}
                >
                  <Text style={styles.filterClearText}>Clear</Text>
                </PressableScale>
              )}
              <PressableScale onPress={() => setFiltersOpen(false)} style={styles.filterDone}>
                <Text style={styles.filterDoneText}>
                  Show {displayed.length} piece{displayed.length === 1 ? '' : 's'}
                </Text>
              </PressableScale>
            </View>
          </SheetScrollView>
        </Sheet>

        {unpackModal}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bgBase,
  },
  safe: {
    flex: 1,
  },
  topScrollableHeader: {
    marginBottom: -2,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(20, 20, 19, 0.08)',
  },
  iconBtnFilled: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    backgroundColor: Colors.locBatangas,
  },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  placeSwitch: {
    flex: 1,
    minWidth: 0,
  },
  stickyBar: {
    backgroundColor: Colors.bgBase,
    paddingTop: 2,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
    zIndex: 10,
  },
  zoneRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
  },
  zoneTab: {
    flex: 1,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zonePill: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: 36,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accent,
  },
  zoneLabel: {
    color: Colors.textSecondary,
    fontSize: FontSize.subhead,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  zoneLabelActive: {
    color: '#FFFFFF',
  },
  zoneCount: {
    color: Colors.textTertiary,
    fontSize: FontSize.footnote,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  zoneCountActive: {
    color: 'rgba(255, 255, 255, 0.75)',
  },
  activeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: Radii.pill,
    backgroundColor: Colors.bgSubtle,
  },
  activeChipText: {
    color: Colors.textPrimary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  filterBody: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xs,
    gap: Spacing.lg,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  typeTile: {
    flexGrow: 1,
    flexBasis: '30%',
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: Radii.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  typeTileActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  typeText: {
    color: Colors.textPrimary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  typeTextActive: {
    color: '#FFFFFF',
  },
  switchGroup: {
    borderRadius: Radii.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    paddingHorizontal: Spacing.lg,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
  },
  switchRowNext: {
    borderTopWidth: 1,
    borderTopColor: Colors.borderGlass,
  },
  switchText: {
    flexShrink: 1,
    color: Colors.textPrimary,
    fontSize: FontSize.body,
  },
  track: {
    width: 46,
    height: 28,
    borderRadius: 14,
    padding: 3,
    backgroundColor: Colors.textInactive,
  },
  trackOn: {
    backgroundColor: Colors.statusClean,
  },
  knob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  knobOn: {
    marginLeft: 18,
  },
  filterFooter: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  filterClear: {
    height: 50,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgSubtle,
  },
  filterClearText: {
    color: Colors.textPrimary,
    fontSize: FontSize.body,
    fontWeight: '600',
  },
  filterDone: {
    flex: 1,
    height: 50,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accent,
  },
  filterDoneText: {
    color: '#FFFFFF',
    fontSize: FontSize.body,
    fontWeight: '700',
  },
  searchRow: {
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.lg,
    paddingHorizontal: Spacing.md,
    height: 42,
    borderWidth: 1,
    borderColor: Colors.borderGlassBright,
  },
  searchInput: {
    flex: 1,
    borderRadius: Radii.xs, // softens the focus ring
    minWidth: 0,
    height: '100%',
    color: Colors.textPrimary,
    fontSize: FontSize.body, // smaller makes iPhones zoom in on focus
    letterSpacing: -0.1,
  },
  clearBtn: {
    padding: 4,
  },
  actionBar: {
    paddingTop: 2,
    paddingBottom: 10,
    gap: 6,
  },
  actionBarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  actionBtnWrap: {
    flexGrow: 1,
  },
  actionBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 34,
    borderRadius: Radii.md,
    paddingHorizontal: 8,
    borderWidth: 1,
  },
  actionBtnLaundry: {
    backgroundColor: Colors.statusLaundry,
    borderColor: Colors.statusLaundry,
  },
  actionBtnClean: {
    backgroundColor: Colors.statusClean,
    borderColor: Colors.statusClean,
  },
  actionBtnIdle: {
    opacity: 0.45,
  },
  actionBtnText: {
    fontSize: FontSize.footnote,
    fontWeight: '700',
    letterSpacing: -0.1,
    flexShrink: 1,
  },
  unpackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.locInTransit,
    borderRadius: Radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  unpackBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.subhead,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  unpackBtnSub: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: FontSize.caption,
  },
  list: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 8,
  },
  empty: {
    alignItems: 'center',
    marginTop: 50,
  },
  emptyIconBox: {
    marginBottom: 14,
    opacity: 0.4,
  },
  emptyTitle: {
    color: Colors.textSecondary,
    fontSize: FontSize.headline,
    fontWeight: '600',
    marginBottom: 4,
  },
  emptyText: {
    color: Colors.textTertiary,
    fontSize: FontSize.callout,
    textAlign: 'center',
    paddingHorizontal: Spacing.xl,
  },
  emptyBtn: {
    marginTop: 18,
    backgroundColor: Colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: Radii.pill,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
  },
  emptyBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.subhead,
    fontWeight: '600',
    letterSpacing: -0.1,
  },

  // Pack Bag session
});