import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
  TextInput,
  Image,
} from 'react-native';
import Tap from '../components/Tap';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useNavigationState, useRoute } from '@react-navigation/native';
import { useWardrobe } from '../context/WardrobeContext';
import { BackLevel, useBackLayer } from '../utils/backLayers';
import { useScrollToTopOnTab } from '../utils/tabs';
import { useToastLift } from '../components/SonnerToast';
import OutfitSwiperRow from '../components/OutfitSwiperRow';
import OutfitTierSeparator from '../components/OutfitTierSeparator';
import WearWizardFlow from '../components/WearWizardFlow';
import { useRewearPrompt } from '../components/RewearPromptModal';
import PressableScale from '../components/PressableScale';
import Sheet, { SheetCloseButton, SheetHeader, SheetScrollView } from '../components/Sheet';
import FadeSlideIn from '../components/FadeSlideIn';
import LiquidGlassLocationSwitch from '../components/LiquidGlassLocationSwitch';
import ScreenHeader from '../components/ScreenHeader';
import {
  SavedOutfit,
  ClothingItem,
  isReadyStatus,
  isSockItem,
  isUndergarmentItem,
  isIntimatesItem,
  calendarDaysAgo,
} from '../types/wardrobe';
import IntimatesMockupBadge from '../components/IntimatesMockupBadge';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import {
  X,
  RotateCcw,
  Dice,
  Check,
  Bookmark,
  Trash2,
  Clock,
  CategoryIcon,
  Sparkles,
  Shirt,
  ChevronRight,
} from '../components/AppIcons';

type TabType = 'dress_me' | 'lookbook' | 'wear_log';
type DressMeMode = 'choose' | 'guided' | 'fit_gen';
type LayoutRowsType = 2 | 3 | 4 | 5 | 6;

const TAG_PRESETS = ['Campus', 'Uniform', 'Casual', 'Friday', 'Rainy Day', 'Library'];

function formatRelativeTime(isoString: string | null | undefined): string {
  if (!isoString) return 'Never worn';
  const diffDays = calendarDaysAgo(isoString);
  if (diffDays <= 0) return 'Worn today';
  if (diffDays === 1) return 'Worn yesterday';
  if (diffDays < 7) return `Worn ${diffDays}d ago`;
  if (diffDays < 30) return `Worn ${Math.floor(diffDays / 7)}w ago`;
  return `Worn ${new Date(isoString).toLocaleDateString()}`;
}

export default function FitGeneratorScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const {
    items,
    currentLocation,
    setCurrentLocation,
    isWearWizardSession,
    setIsWearWizardSession,
    savedOutfits,
    wearHistory,
    addSavedOutfit,
    deleteSavedOutfit,
    logOutfitWorn,
    deleteWearLog,
    showToast,
    getLocationLabel,
  } = useWardrobe();
  const { requestWear, rewearModal } = useRewearPrompt();

  // Top sub-tabs: Dress Me, Lookbook, Wear Log
  const [activeTab, setActiveTab] = useState<TabType>('dress_me');

  // Dress Me mode: 'choose' (only 2 buttons) | 'guided' (iPhone setup wizard) | 'fit_gen' (classic UI)
  const [dressMeMode, setDressMeMode] = useState<DressMeMode>('choose');

  // Loaded outfit from Lookbook for Guided Fit review
  const [loadedOutfit, setLoadedOutfit] = useState<SavedOutfit | null>(null);

  // ── Classic Fit Gen States ────────────────────────────────────────────
  const [layoutRows, setLayoutRows] = useState<LayoutRowsType>(3);
  const [cleanOnly, setCleanOnly] = useState(true);
  const [uniformOnly, setUniformOnly] = useState(false);

  // Save outfit modal state for classic Fit Gen
  const [saveModalVisible, setSaveModalVisible] = useState(false);
  // The tab itself, not whether a sheet covers it: its Back step must outlive the sheet
  const onThisTab = useNavigationState((state) => state.routes[state.index].name === 'FitGen');
  const inFitGen = activeTab === 'dress_me' && dressMeMode === 'fit_gen';
  useBackLayer(onThisTab && inFitGen, BackLevel.task, () => setDressMeMode('choose'));
  useToastLift(onThisTab && inFitGen ? 60 : 0); // clears the Roll / Save / Wear dock
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useScrollToTopOnTab(scrollRef);
  const [outfitNameInput, setOutfitNameInput] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>(['Campus']);

  // Row selection indices (Tops, Bottoms, Shoes, Acc, Socks, Undergarments)
  const [topIdx, setTopIdx] = useState(0);
  const [bottomIdx, setBottomIdx] = useState(0);
  const [shoesIdx, setShoesIdx] = useState(0);
  const [accIdx, setAccIdx] = useState(0);
  const [sockIdx, setSockIdx] = useState(0);
  const [undIdx, setUndIdx] = useState(0);

  // Row lock states (pin on garment)
  const [lockTop, setLockTop] = useState(false);
  const [lockBottom, setLockBottom] = useState(false);
  const [lockShoes, setLockShoes] = useState(false);
  const [lockAcc, setLockAcc] = useState(false);
  const [lockSock, setLockSock] = useState(false);
  const [lockUnd, setLockUnd] = useState(false);

  // Programmatic scroll refs
  const topListRef = useRef<any>(null);
  const bottomListRef = useRef<any>(null);
  const shoesListRef = useRef<any>(null);
  const accListRef = useRef<any>(null);
  const sockListRef = useRef<any>(null);
  const undListRef = useRef<any>(null);

  // Kinetic dice rotation animation
  const diceRotateAnim = useRef(new Animated.Value(0)).current;

  // Filter items for each row in classic Fit Gen
  const tops = useMemo(() => {
    return items.filter((i) => {
      if (i.location !== currentLocation) return false;
      if (cleanOnly && !isReadyStatus(i.status)) return false;
      if (uniformOnly && !i.isUniformWhiteTee) return false;
      return i.category === 'tops' || i.category === 'outerwear';
    });
  }, [items, currentLocation, cleanOnly, uniformOnly]);

  const bottoms = useMemo(() => {
    return items.filter((i) => {
      if (i.location !== currentLocation) return false;
      if (cleanOnly && !isReadyStatus(i.status)) return false;
      return i.category === 'bottoms';
    });
  }, [items, currentLocation, cleanOnly]);

  const shoes = useMemo(() => {
    return items.filter((i) => {
      if (i.location !== currentLocation) return false;
      if (cleanOnly && !isReadyStatus(i.status)) return false;
      return i.category === 'footwear';
    });
  }, [items, currentLocation, cleanOnly]);

  const accessories = useMemo(() => {
    return items.filter((i) => {
      if (i.location !== currentLocation) return false;
      if (cleanOnly && !isReadyStatus(i.status)) return false;
      return i.category === 'accessories';
    });
  }, [items, currentLocation, cleanOnly]);

  const socks = useMemo(() => {
    return items.filter((i) => {
      if (i.location !== currentLocation) return false;
      if (cleanOnly && !isReadyStatus(i.status)) return false;
      return isSockItem(i);
    });
  }, [items, currentLocation, cleanOnly]);

  const undergarments = useMemo(() => {
    return items.filter((i) => {
      if (i.location !== currentLocation) return false;
      if (cleanOnly && !isReadyStatus(i.status)) return false;
      return isUndergarmentItem(i);
    });
  }, [items, currentLocation, cleanOnly]);

  // Clamp indices
  useEffect(() => {
    if (tops.length > 0 && topIdx >= tops.length) setTopIdx(Math.max(0, tops.length - 1));
  }, [tops.length, topIdx]);

  useEffect(() => {
    if (bottoms.length > 0 && bottomIdx >= bottoms.length) setBottomIdx(Math.max(0, bottoms.length - 1));
  }, [bottoms.length, bottomIdx]);

  useEffect(() => {
    if (shoes.length > 0 && shoesIdx >= shoes.length) setShoesIdx(Math.max(0, shoes.length - 1));
  }, [shoes.length, shoesIdx]);

  useEffect(() => {
    if (accessories.length > 0 && accIdx >= accessories.length) setAccIdx(Math.max(0, accessories.length - 1));
  }, [accessories.length, accIdx]);

  useEffect(() => {
    if (socks.length > 0 && sockIdx >= socks.length) setSockIdx(Math.max(0, socks.length - 1));
  }, [socks.length, sockIdx]);

  useEffect(() => {
    if (undergarments.length > 0 && undIdx >= undergarments.length) setUndIdx(Math.max(0, undergarments.length - 1));
  }, [undergarments.length, undIdx]);

  // Handle Home quick action navigation
  useEffect(() => {
    if (route.params?.startWizard) {
      setActiveTab('dress_me');
      setDressMeMode('guided');
      setIsWearWizardSession(true);
      navigation.setParams({ startWizard: undefined });
    }
  }, [route.params?.startWizard, navigation, setIsWearWizardSession]);

  // A tapped message leads to the Lookbook or Wear Log
  useEffect(() => {
    if (!route.params?.section) return;
    setActiveTab(route.params.section);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    navigation.setParams({ section: undefined });
  }, [route.params?.section, navigation]);

  // Mode select handlers
  const handleSelectGuidedFit = () => {
    setDressMeMode('guided');
    setIsWearWizardSession(true);
  };

  const handleSelectFitGen = () => {
    setIsWearWizardSession(false);
    setDressMeMode('fit_gen');
  };

  const handleExitGuidedFit = () => {
    setIsWearWizardSession(false);
    setDressMeMode('choose');
  };

  // Shuffle for classic Fit Gen
  const handleShuffle = () => {
    diceRotateAnim.setValue(0);
    Animated.spring(diceRotateAnim, {
      toValue: 1,
      tension: 200,
      friction: 12,
      useNativeDriver: true,
    }).start();

    if (!lockTop && tops.length > 1) {
      let next = Math.floor(Math.random() * tops.length);
      if (next === topIdx && tops.length > 1) next = (next + 1) % tops.length;
      setTopIdx(next);
    }
    if (!lockBottom && bottoms.length > 1) {
      let next = Math.floor(Math.random() * bottoms.length);
      if (next === bottomIdx && bottoms.length > 1) next = (next + 1) % bottoms.length;
      setBottomIdx(next);
    }
    if (!lockShoes && shoes.length > 1 && layoutRows >= 3) {
      let next = Math.floor(Math.random() * shoes.length);
      if (next === shoesIdx && shoes.length > 1) next = (next + 1) % shoes.length;
      setShoesIdx(next);
    }
    if (!lockAcc && accessories.length > 1 && layoutRows >= 4) {
      let next = Math.floor(Math.random() * accessories.length);
      if (next === accIdx && accessories.length > 1) next = (next + 1) % accessories.length;
      setAccIdx(next);
    }
    if (!lockSock && socks.length > 1 && layoutRows >= 5) {
      let next = Math.floor(Math.random() * socks.length);
      if (next === sockIdx && socks.length > 1) next = (next + 1) % socks.length;
      setSockIdx(next);
    }
    if (!lockUnd && undergarments.length > 1 && layoutRows >= 6) {
      let next = Math.floor(Math.random() * undergarments.length);
      if (next === undIdx && undergarments.length > 1) next = (next + 1) % undergarments.length;
      setUndIdx(next);
    }
  };

  const handleReset = () => {
    setTopIdx(0);
    setBottomIdx(0);
    setShoesIdx(0);
    setAccIdx(0);
    setSockIdx(0);
    setUndIdx(0);
    setLockTop(false);
    setLockBottom(false);
    setLockShoes(false);
    setLockAcc(false);
    setLockSock(false);
    setLockUnd(false);
  };

  const isAnyRowPinned = lockTop || lockBottom || lockShoes || lockAcc || lockSock || lockUnd;
  const isAnyRowOffset =
    topIdx > 0 || bottomIdx > 0 || shoesIdx > 0 || accIdx > 0 || sockIdx > 0 || undIdx > 0;
  const showResetBtn = isAnyRowPinned || isAnyRowOffset;

  const currentSelection = useMemo(() => {
    const top = tops[topIdx] ?? tops[0] ?? null;
    const bottom = bottoms[bottomIdx] ?? bottoms[0] ?? null;
    const shoe = layoutRows >= 3 ? (shoes[shoesIdx] ?? shoes[0] ?? null) : null;
    const acc = layoutRows >= 4 ? (accessories[accIdx] ?? accessories[0] ?? null) : null;
    const sock = layoutRows >= 5 ? (socks[sockIdx] ?? socks[0] ?? null) : null;
    const und = layoutRows >= 6 ? (undergarments[undIdx] ?? undergarments[0] ?? null) : null;
    return { top, bottom, shoe, acc, sock, und };
  }, [
    tops,
    topIdx,
    bottoms,
    bottomIdx,
    shoes,
    shoesIdx,
    accessories,
    accIdx,
    socks,
    sockIdx,
    undergarments,
    undIdx,
    layoutRows,
  ]);

  const handleWearToday = () => {
    const picked = [
      currentSelection.top,
      currentSelection.bottom,
      currentSelection.shoe,
      currentSelection.acc,
      currentSelection.sock,
      currentSelection.und,
    ].filter(Boolean) as ClothingItem[];
    const itemIds = picked.map((it) => it.id);

    if (itemIds.length === 0) {
      showToast({ message: 'No items selected to wear', type: 'warning' });
      return;
    }
    // All clean → logs straight away. Any already-worn piece → asks first.
    requestWear({
      items: picked,
      onConfirm: () => logOutfitWorn(itemIds, 'Fit Gen Roll'),
    });
  };

  const handleOpenSaveModal = () => {
    if (!currentSelection.top && !currentSelection.bottom) {
      showToast({ message: 'Select clothes first before saving', type: 'warning' });
      return;
    }
    if (!currentSelection.top || !currentSelection.bottom) {
      showToast({ message: 'Outfit needs at least a top and bottom', type: 'warning' });
      return;
    }
    setOutfitNameInput(`Outfit #${savedOutfits.length + 1}`);
    setSelectedTags(['Campus']);
    setSaveModalVisible(true);
  };

  const handleConfirmSaveLookbook = () => {
    if (!currentSelection.top || !currentSelection.bottom) return; // checked before opening

    const newOutfit: SavedOutfit = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: outfitNameInput.trim() || `Outfit #${savedOutfits.length + 1}`,
      topId: currentSelection.top.id,
      bottomId: currentSelection.bottom.id,
      shoesId: currentSelection.shoe?.id ?? null,
      accessoriesId: currentSelection.acc?.id ?? null,
      socksId: currentSelection.sock?.id ?? null,
      underwearId: currentSelection.und?.id ?? null,
      tags: selectedTags,
      createdAt: new Date().toISOString(),
      lastWornAt: null,
    };

    addSavedOutfit(newOutfit);
    setSaveModalVisible(false);
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleOpenInWizard = (outfit: SavedOutfit, hasPieces: boolean) => {
    setLoadedOutfit(outfit);
    setActiveTab('dress_me');
    setDressMeMode('guided');
    setIsWearWizardSession(true);
    showToast({
      message: hasPieces
        ? `Loaded "${outfit.name}" into Guided Fit`
        : `"${outfit.name}" has no pieces left, so pick new ones`,
      type: 'info',
    });
  };

  const handleClearInitialOutfit = useCallback(() => {
    setLoadedOutfit(null);
  }, []);

  const rowHeights = useMemo(() => {
    if (layoutRows === 2) return { top: 220, bottom: 230, shoes: 0, acc: 0, socks: 0, und: 0 };
    if (layoutRows === 3) return { top: 165, bottom: 185, shoes: 115, acc: 0, socks: 0, und: 0 };
    if (layoutRows === 4) return { top: 135, bottom: 145, shoes: 100, acc: 100, socks: 0, und: 0 };
    if (layoutRows === 5) return { top: 120, bottom: 130, shoes: 95, acc: 95, socks: 95, und: 0 };
    return { top: 110, bottom: 120, shoes: 90, acc: 90, socks: 90, und: 90 };
  }, [layoutRows]);

  const diceSpin = diceRotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const getOutfitAvailability = (outfit: SavedOutfit) => {
    const outfitItemIds = [
      outfit.topId,
      outfit.bottomId,
      outfit.outerwearId,
      outfit.shoesId,
      outfit.accessoriesId,
      outfit.socksId,
      outfit.underwearId,
    ].filter(Boolean);

    const outfitItems = outfitItemIds.map((id) => items.find((i) => i.id === id)).filter(Boolean);

    if (outfitItems.length === 0) {
      return { status: 'missing', label: 'Pieces Removed', color: Colors.statusMisplaced };
    }
    if (outfitItems.length < outfitItemIds.length) {
      return { status: 'missing', label: '1+ Piece Removed', color: Colors.statusMisplaced };
    }
    if (outfitItems.some((i) => i?.status === 'misplaced')) {
      return { status: 'misplaced', label: 'Piece Misplaced', color: Colors.statusMisplaced };
    }
    const inLaundry = outfitItems.some((i) => i?.status === 'in_laundry' || i?.status === 'drying');
    if (inLaundry) {
      return { status: 'laundry', label: 'Piece in Laundry', color: Colors.statusLaundry };
    }
    const atDifferentLocation = outfitItems.some((i) => i?.location !== currentLocation);
    if (atDifferentLocation) {
      const otherLoc = outfitItems.find((i) => i?.location !== currentLocation)?.location;
      return {
        status: 'away',
        label: `Piece at ${otherLoc ? getLocationLabel(otherLoc) : 'Other Location'}`,
        color: Colors.statusWorn,
      };
    }
    const isWorn = outfitItems.some((i) => i?.status === 'worn');
    if (isWorn) {
      return { status: 'worn', label: 'Piece Worn / Re-wearable', color: Colors.statusWorn };
    }
    return {
      status: 'ready',
      label: `Ready at ${getLocationLabel(currentLocation)}`,
      color: Colors.statusClean,
    };
  };

  const place = getLocationLabel(currentLocation);

  // If in Guided Fit mode, render full-screen pure white wizard directly
  if (activeTab === 'dress_me' && dressMeMode === 'guided') {
    return (
      <WearWizardFlow
        initialOutfit={loadedOutfit}
        onClearInitialOutfit={handleClearInitialOutfit}
        onExit={handleExitGuidedFit}
        onCompleteLog={() => setDressMeMode('choose')}
        onAddClothes={() =>
          navigation.navigate('Add')
        }
      />
    );
  }

  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top']}>
        {/* Top Header & Sub-Tabs */}
        <FadeSlideIn delay={0} fromY={-8}>
          <ScreenHeader
            title="Outfits"
            subtitle={`Ready to wear at ${place}`}
            place={currentLocation}
          >
            <LiquidGlassLocationSwitch
              currentLocation={currentLocation}
              onChange={setCurrentLocation}
            />
          </ScreenHeader>
        </FadeSlideIn>

        <FadeSlideIn delay={30} fromY={6}>
          <View style={styles.subTabsContainer} accessibilityRole="tablist">
            <PressableScale
              onPress={() => setActiveTab('dress_me')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'dress_me' }}
              style={[styles.subTab, activeTab === 'dress_me' && styles.subTabActive]}
            >
              <Text
                style={[
                  styles.subTabText,
                  activeTab === 'dress_me' && styles.subTabTextActive,
                ]}
              >
                Get Dressed
              </Text>
              {activeTab === 'dress_me' && <View style={styles.activeTabIndicator} />}
            </PressableScale>

            <PressableScale
              onPress={() => {
                setIsWearWizardSession(false);
                setActiveTab('lookbook');
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'lookbook' }}
              style={[styles.subTab, activeTab === 'lookbook' && styles.subTabActive]}
            >
              <Text
                style={[
                  styles.subTabText,
                  activeTab === 'lookbook' && styles.subTabTextActive,
                ]}
              >
                Lookbook ({savedOutfits.length})
              </Text>
              {activeTab === 'lookbook' && <View style={styles.activeTabIndicator} />}
            </PressableScale>

            <PressableScale
              onPress={() => {
                setIsWearWizardSession(false);
                setActiveTab('wear_log');
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'wear_log' }}
              style={[styles.subTab, activeTab === 'wear_log' && styles.subTabActive]}
            >
              <Text
                style={[
                  styles.subTabText,
                  activeTab === 'wear_log' && styles.subTabTextActive,
                ]}
              >
                Wear Log ({wearHistory.length})
              </Text>
              {activeTab === 'wear_log' && <View style={styles.activeTabIndicator} />}
            </PressableScale>
          </View>
        </FadeSlideIn>

        {/* ─── TAB 1: GET DRESSED ─────────────────────────────────────── */}
        {activeTab === 'dress_me' && (
          <View style={{ flex: 1 }}>
            {/* MODE 1: CHOOSE (ONLY TWO BUTTONS) */}
            {dressMeMode === 'choose' && (
              <ScrollView
                contentContainerStyle={[
                  styles.twoButtonsCenterContainer,
                  { paddingBottom: insets.bottom + 100 },
                ]}
              >
                <FadeSlideIn delay={40} fromY={12} style={styles.twoButtonsFadeWrap}>
                  <View style={styles.twoButtonsWrapper}>
                    {/* BUTTON 1: Guided Fit (Setup Wizard Style) */}
                    <PressableScale
                      onPress={handleSelectGuidedFit}
                      scaleTo={0.97}
                      style={styles.modeChooserTouch}
                    >
                      <View style={styles.modeChooserCard}>
                        <View style={styles.modeIconCirclePrimary}>
                          <Sparkles size={26} color="#FFFFFF" />
                        </View>
                        <View style={styles.modeTextContainer}>
                          <Text style={styles.modeCardTitle}>Guided Fit</Text>
                          <Text style={styles.modeCardSubtitle}>
                            Step-by-step setup wizard
                          </Text>
                        </View>
                        <ChevronRight size={18} color={Colors.textTertiary} strokeWidth={2.4} />
                      </View>
                    </PressableScale>

                    {/* BUTTON 2: Fit Gen (Classic Swiper Style) */}
                    <PressableScale
                      onPress={handleSelectFitGen}
                      scaleTo={0.97}
                      style={styles.modeChooserTouch}
                    >
                      <View style={styles.modeChooserCard}>
                        <View style={styles.modeIconCircleSecondary}>
                          <Dice size={24} color={Colors.textPrimary} weight="bold" />
                        </View>
                        <View style={styles.modeTextContainer}>
                          <Text style={styles.modeCardTitle}>Fit Gen</Text>
                          <Text style={styles.modeCardSubtitle}>
                            Roll & swipe combinations
                          </Text>
                        </View>
                        <ChevronRight size={18} color={Colors.textTertiary} strokeWidth={2.4} />
                      </View>
                    </PressableScale>
                  </View>
                </FadeSlideIn>
              </ScrollView>
            )}

            {/* MODE 2: CLASSIC FIT GEN UI */}
            {dressMeMode === 'fit_gen' && (
              <View style={{ flex: 1 }}>
                {items.length === 0 ? (
                  <View style={styles.emptyStudioState}>
                    <View style={styles.emptyStudioIconWrap}>
                      <Shirt size={44} color={Colors.accent} strokeWidth={1.8} />
                    </View>
                    <Text style={styles.emptyStudioTitle}>Closet is Empty</Text>
                    <Text style={styles.emptyStudioSub}>
                      Add clothes to your closet first to start rolling outfits.
                    </Text>
                  </View>
                ) : (
                  <>
                    {/* Scannable Studio Toolbar with Back-to-Modes button */}
                    <FadeSlideIn delay={40} fromY={6}>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.studioToolbar}
                      >
                        <Tap
                          onPress={() => setDressMeMode('choose')}
                          accessibilityLabel="← Modes, go back"
                          activeOpacity={0.8}
                          style={styles.backToModesBtn}
                        >
                          <Text style={styles.backToModesBtnText}>← Modes</Text>
                        </Tap>

                        {/* Layer Count Segmented Pills */}
                        <View style={styles.layerPillWrap}>
                          {([2, 3, 4, 5, 6] as LayoutRowsType[]).map((r) => {
                            const active = layoutRows === r;
                            return (
                              <Tap
                                key={r}
                                onPress={() => setLayoutRows(r)}
                                hitWidth={0}
                                accessibilityState={{ selected: active }}
                                accessibilityLabel={`${r}P, ${r} pieces`}
                                style={[styles.layerPill, active && styles.layerPillActive]}
                                activeOpacity={0.8}
                              >
                                <Text
                                  style={[
                                    styles.layerPillText,
                                    active && styles.layerPillTextActive,
                                  ]}
                                >
                                  {r}P
                                </Text>
                              </Tap>
                            );
                          })}
                        </View>

                        {/* Filter Toggle Chips */}
                        <Tap
                          onPress={() => setCleanOnly(!cleanOnly)}
                          accessibilityState={{ selected: cleanOnly }}
                          activeOpacity={0.8}
                          style={[styles.filterChip, cleanOnly && styles.filterChipActive]}
                        >
                          <View
                            style={[
                              styles.filterChipDot,
                              {
                                backgroundColor: cleanOnly
                                  ? Colors.statusClean
                                  : Colors.textTertiary,
                              },
                            ]}
                          />
                          <Text
                            style={[
                              styles.filterChipText,
                              cleanOnly && styles.filterChipTextActive,
                            ]}
                          >
                            Clean Only
                          </Text>
                        </Tap>

                        <Tap
                          onPress={() => setUniformOnly(!uniformOnly)}
                          accessibilityState={{ selected: uniformOnly }}
                          activeOpacity={0.8}
                          style={[styles.filterChip, uniformOnly && styles.filterChipActive]}
                        >
                          <Shirt
                            size={12}
                            color={uniformOnly ? Colors.locBatangas : Colors.textSecondary}
                          />
                          <Text
                            style={[
                              styles.filterChipText,
                              uniformOnly && { color: Colors.locBatangas, fontWeight: '700' },
                            ]}
                          >
                            Uniform
                          </Text>
                        </Tap>

                        {showResetBtn && (
                          <Tap
                            onPress={handleReset}
                            activeOpacity={0.8}
                            style={styles.resetChip}
                          >
                            <RotateCcw size={11} color={Colors.textSecondary} />
                            <Text style={styles.resetChipText}>Reset</Text>
                          </Tap>
                        )}
                      </ScrollView>
                    </FadeSlideIn>

                    {/* Multi-Row Swiper Canvas */}
                    <ScrollView
                      ref={scrollRef}
                      style={styles.canvasScroll}
                      contentContainerStyle={[
                        styles.canvasContent,
                        { paddingBottom: insets.bottom + 170 },
                      ]}
                      showsVerticalScrollIndicator={false}
                      bounces={false}
                    >
                      <OutfitTierSeparator
                        category="tops"
                        label="TOPS & OUTERWEAR"
                        activeItem={currentSelection.top}
                        isLocked={lockTop}
                        itemCount={tops.length}
                        currentIndex={tops.length > 0 ? topIdx + 1 : 0}
                      />
                      <OutfitSwiperRow
                        items={tops}
                        selectedIndex={topIdx}
                        onSelectIndex={setTopIdx}
                        isLocked={lockTop}
                        onToggleLock={() => setLockTop(!lockTop)}
                        rowHeight={rowHeights.top}
                        scrollRef={topListRef}
                        category="tops"
                      />

                      <OutfitTierSeparator
                        category="bottoms"
                        label="BOTTOMS"
                        activeItem={currentSelection.bottom}
                        isLocked={lockBottom}
                        itemCount={bottoms.length}
                        currentIndex={bottoms.length > 0 ? bottomIdx + 1 : 0}
                      />
                      <OutfitSwiperRow
                        items={bottoms}
                        selectedIndex={bottomIdx}
                        onSelectIndex={setBottomIdx}
                        isLocked={lockBottom}
                        onToggleLock={() => setLockBottom(!lockBottom)}
                        rowHeight={rowHeights.bottom}
                        scrollRef={bottomListRef}
                        category="bottoms"
                      />

                      {layoutRows >= 3 && (
                        <>
                          <OutfitTierSeparator
                            category="footwear"
                            label="FOOTWEAR"
                            activeItem={currentSelection.shoe}
                            isLocked={lockShoes}
                            itemCount={shoes.length}
                            currentIndex={shoes.length > 0 ? shoesIdx + 1 : 0}
                          />
                          <OutfitSwiperRow
                            items={shoes}
                            selectedIndex={shoesIdx}
                            onSelectIndex={setShoesIdx}
                            isLocked={lockShoes}
                            onToggleLock={() => setLockShoes(!lockShoes)}
                            rowHeight={rowHeights.shoes}
                            scrollRef={shoesListRef}
                            category="footwear"
                          />
                        </>
                      )}

                      {layoutRows >= 4 && (
                        <>
                          <OutfitTierSeparator
                            category="accessories"
                            label="ACCESSORIES"
                            activeItem={currentSelection.acc}
                            isLocked={lockAcc}
                            itemCount={accessories.length}
                            currentIndex={accessories.length > 0 ? accIdx + 1 : 0}
                          />
                          <OutfitSwiperRow
                            items={accessories}
                            selectedIndex={accIdx}
                            onSelectIndex={setAccIdx}
                            isLocked={lockAcc}
                            onToggleLock={() => setLockAcc(!lockAcc)}
                            rowHeight={rowHeights.acc}
                            scrollRef={accListRef}
                            category="accessories"
                          />
                        </>
                      )}

                      {layoutRows >= 5 && (
                        <>
                          <OutfitTierSeparator
                            category="socks"
                            label="SOCKS"
                            activeItem={currentSelection.sock}
                            isLocked={lockSock}
                            itemCount={socks.length}
                            currentIndex={socks.length > 0 ? sockIdx + 1 : 0}
                          />
                          <OutfitSwiperRow
                            items={socks}
                            selectedIndex={sockIdx}
                            onSelectIndex={setSockIdx}
                            isLocked={lockSock}
                            onToggleLock={() => setLockSock(!lockSock)}
                            rowHeight={rowHeights.socks}
                            scrollRef={sockListRef}
                            category="socks"
                            emptyLabel="No socks here"
                          />
                        </>
                      )}

                      {layoutRows >= 6 && (
                        <>
                          <OutfitTierSeparator
                            category="underwear"
                            label="UNDERGARMENTS"
                            activeItem={currentSelection.und}
                            isLocked={lockUnd}
                            itemCount={undergarments.length}
                            currentIndex={undergarments.length > 0 ? undIdx + 1 : 0}
                          />
                          <OutfitSwiperRow
                            items={undergarments}
                            selectedIndex={undIdx}
                            onSelectIndex={setUndIdx}
                            isLocked={lockUnd}
                            onToggleLock={() => setLockUnd(!lockUnd)}
                            rowHeight={rowHeights.und}
                            scrollRef={undListRef}
                            category="underwear"
                            emptyLabel="No undergarments here"
                          />
                        </>
                      )}
                    </ScrollView>

                    {/* Floating Bottom Dock */}
                    <View
                      pointerEvents="box-none"
                      style={[styles.dockWrapper, { bottom: insets.bottom + 88 }]}
                    >
                      <View style={styles.floatingDock}>
                        <PressableScale
                          onPress={handleShuffle}
                          scaleTo={0.92}
                          style={styles.dockDiceBtn}
                        >
                          <Animated.View style={{ transform: [{ rotate: diceSpin }] }}>
                            <Dice size={19} color="#FFFFFF" weight="bold" />
                          </Animated.View>
                          <Text style={styles.dockDiceText}>Roll</Text>
                        </PressableScale>

                        <PressableScale
                          onPress={handleOpenSaveModal}
                          scaleTo={0.94}
                          style={styles.dockSaveBtn}
                        >
                          <Bookmark size={14} color={Colors.textPrimary} />
                          <Text style={styles.dockSaveText}>Save</Text>
                        </PressableScale>

                        <PressableScale
                          onPress={handleWearToday}
                          scaleTo={0.94}
                          style={styles.dockWearBtn}
                        >
                          <Check size={14} color="#FFFFFF" strokeWidth={2.8} />
                          <Text style={styles.dockWearText}>Wear Today</Text>
                        </PressableScale>
                      </View>
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        )}

        {/* ─── TAB 2: LOOKBOOK ────────────────────────────────────────── */}
        {activeTab === 'lookbook' && (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[
              styles.lookbookScroll,
              { paddingBottom: insets.bottom + 90 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {savedOutfits.length === 0 ? (
              <View style={styles.emptyLookbook}>
                <Bookmark size={40} color={Colors.textTertiary} />
                <Text style={styles.emptyLookbookTitle}>Lookbook is Empty</Text>
                <Text style={styles.emptyLookbookSub}>
                  Roll in Fit Gen or complete Guided Fit and save your favorites to bookmark them.
                </Text>
              </View>
            ) : (
              savedOutfits.map((outfit) => {
                const avail = getOutfitAvailability(outfit);
                const top = items.find((i) => i.id === outfit.topId);
                const outerwear = items.find((i) => i.id === outfit.outerwearId);
                const bottom = items.find((i) => i.id === outfit.bottomId);
                const shoe = items.find((i) => i.id === outfit.shoesId);
                const acc = items.find((i) => i.id === outfit.accessoriesId);
                const sock = items.find((i) => i.id === outfit.socksId);
                const und = items.find((i) => i.id === outfit.underwearId);
                // Only pieces still in the closet: a saved outfit can outlive its clothes
                const pieces = [top, outerwear, bottom, shoe, acc, sock, und].filter(
                  (p, i, arr): p is ClothingItem =>
                    !!p && arr.findIndex((q) => q?.id === p.id) === i,
                );
                const hasPieces = pieces.length > 0;

                return (
                  <View key={outfit.id} style={styles.lookbookCard}>
                    <View style={styles.specular} />

                    <View style={styles.lookbookHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.lookbookTitle}>{outfit.name}</Text>
                        <Text style={styles.lookbookWornMeta}>
                          {formatRelativeTime(outfit.lastWornAt)}
                        </Text>
                        <View style={styles.tagWrap}>
                          {outfit.tags.map((t) => (
                            <View key={t} style={styles.lookbookTagPill}>
                              <Text style={styles.lookbookTagText}>{t}</Text>
                            </View>
                          ))}
                        </View>
                      </View>

                      <Tap
                        onPress={() => deleteSavedOutfit(outfit.id)}
                        accessibilityLabel={`Delete ${outfit.name}`}
                        style={styles.trashBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Trash2 size={16} color={Colors.textTertiary} />
                      </Tap>
                    </View>

                    <View style={styles.collageRow}>
                      {!hasPieces && (
                        <Text style={styles.noPiecesText}>
                          These clothes are no longer in your closet. Tap Review / Swap to pick new ones.
                        </Text>
                      )}
                      {pieces.map((piece) => (
                        <View key={piece.id} style={styles.collageThumb}>
                          {isIntimatesItem(piece) ? (
                            <IntimatesMockupBadge item={piece} variant="thumb" size={56} />
                          ) : piece.imageUrl ? (
                            <Image
                              source={{ uri: piece.imageUrl }}
                              style={styles.collageImage}
                              resizeMode="contain"
                            />
                          ) : (
                            <CategoryIcon
                              category={isSockItem(piece) ? 'socks' : piece.category}
                              size={22}
                              color={Colors.textSecondary}
                            />
                          )}
                        </View>
                      ))}
                    </View>

                    <View style={styles.lookbookFooter}>
                      <View
                        style={[
                          styles.availBadge,
                          {
                            backgroundColor: avail.color + '14',
                            borderColor: avail.color + '40',
                          },
                        ]}
                      >
                        <View style={[styles.availDot, { backgroundColor: avail.color }]} />
                        <Text style={[styles.availText, { color: avail.color }]} numberOfLines={1}>
                          {avail.label}
                        </Text>
                      </View>

                      <View style={styles.lookbookActionGroup}>
                        <PressableScale
                          scaleTo={0.94}
                          onPress={() => handleOpenInWizard(outfit, hasPieces)}
                          style={styles.openInStudioBtn}
                        >
                          <Text style={styles.openInStudioText}>Review / Swap</Text>
                        </PressableScale>

                        <PressableScale
                          scaleTo={0.94}
                          disabled={!hasPieces}
                          accessibilityState={{ disabled: !hasPieces }}
                          onPress={() => {
                            const ids = pieces.map((p) => p.id);
                            // Clean outfit → logs straight away. Worn pieces → asks first.
                            requestWear({
                              items: pieces,
                              onConfirm: () => logOutfitWorn(ids, outfit.name, outfit.id),
                            });
                          }}
                          style={[styles.wearLookbookBtn, !hasPieces && styles.wearLookbookBtnDisabled]}
                        >
                          <Text
                            style={[
                              styles.wearLookbookBtnText,
                              !hasPieces && styles.wearLookbookBtnTextDisabled,
                            ]}
                          >
                            Wear This
                          </Text>
                        </PressableScale>
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        )}

        {/* ─── TAB 3: WEAR LOG ────────────────────────────────────────── */}
        {activeTab === 'wear_log' && (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[
              styles.wearLogScroll,
              { paddingBottom: insets.bottom + 90 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {wearHistory.length === 0 ? (
              <View style={styles.emptyLookbook}>
                <Clock size={40} color={Colors.textTertiary} />
                <Text style={styles.emptyLookbookTitle}>No Wear Logs Yet</Text>
                <Text style={styles.emptyLookbookSub}>
                  When you wear outfits, they will appear here chronologically.
                </Text>
              </View>
            ) : (
              wearHistory.map((log) => {
                const dateFormatted = new Date(log.wornAt).toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                });
                const wornPieces = Array.from(new Set(log.itemIds))
                  .map((id) => items.find((i) => i.id === id))
                  .filter(Boolean);

                return (
                  <View key={log.id} style={styles.wearLogCard}>
                    <View style={styles.wearLogHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.wearLogTitle}>
                          {log.outfitName || 'Daily Outfit'}
                        </Text>
                        <Text style={styles.wearLogDate}>{dateFormatted}</Text>
                      </View>

                      <View style={styles.wearLogRight}>
                        <View style={styles.wearLogLocBadge}>
                          <Text style={styles.wearLogLocText}>
                            {getLocationLabel(log.location)}
                          </Text>
                        </View>
                        <Tap
                          onPress={() => deleteWearLog(log.id)}
                          accessibilityLabel="Delete this wear log entry"
                          style={styles.wearLogTrash}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Trash2 size={14} color={Colors.textTertiary} />
                        </Tap>
                      </View>
                    </View>

                    <View style={styles.wearLogThumbsRow}>
                      {wornPieces.map((p) => (
                        <View key={p?.id} style={styles.wearLogThumb}>
                          {p && isIntimatesItem(p) ? (
                            <IntimatesMockupBadge item={p} variant="thumb" size={44} />
                          ) : p?.imageUrl ? (
                            <Image
                              source={{ uri: p.imageUrl }}
                              style={{ width: 44, height: 44 }}
                              resizeMode="contain"
                            />
                          ) : (
                            <CategoryIcon
                              category={p ? (isSockItem(p) ? 'socks' : p.category) : 'tops'}
                              size={20}
                              color={Colors.textSecondary}
                            />
                          )}
                        </View>
                      ))}
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        )}

        {/* Save to Lookbook Modal for Classic Fit Gen */}
        <Sheet
          visible={saveModalVisible}
          onClose={() => setSaveModalVisible(false)}
          label="Save to Lookbook"
          header={
            <SheetHeader title="Save to Lookbook">
              <SheetCloseButton onPress={() => setSaveModalVisible(false)} />
            </SheetHeader>
          }
        >
            <SheetScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: Spacing.xl, paddingBottom: insets.bottom + Spacing.xl }}
            >
              <Text style={styles.filterSectionLabel}>OUTFIT NAME</Text>
              <TextInput
                style={styles.modalInput}
                value={outfitNameInput}
                onChangeText={setOutfitNameInput}
                accessibilityLabel="Outfit name"
                placeholder="e.g. Wednesday Lab Outfit, Uniqlo Monday"
                placeholderTextColor={Colors.textTertiary}
                autoFocus
              />

              <Text style={[styles.filterSectionLabel, { marginTop: 14 }]}>TAGS</Text>
              <View style={styles.tagPresetRow}>
                {TAG_PRESETS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <Tap
                      key={tag}
                      onPress={() => toggleTag(tag)}
                      accessibilityState={{ selected: active }}
                      style={[styles.tagPresetBtn, active && styles.tagPresetBtnActive]}
                    >
                      <Text style={[styles.tagPresetText, active && styles.tagPresetTextActive]}>
                        {tag}
                      </Text>
                    </Tap>
                  );
                })}
              </View>

              <PressableScale
                onPress={handleConfirmSaveLookbook}
                style={styles.modalDoneBtn}
              >
                <Text style={styles.modalDoneText}>Save Outfit</Text>
              </PressableScale>
            </SheetScrollView>
        </Sheet>
      </SafeAreaView>
      {rewearModal}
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
  subTabsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderGlass,
  },
  subTab: {
    paddingVertical: 10,
    marginRight: 20,
    position: 'relative',
  },
  subTabActive: {},
  subTabText: {
    fontSize: FontSize.subhead,
    fontWeight: '500',
    color: Colors.textTertiary,
  },
  subTabTextActive: {
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  activeTabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: Colors.textPrimary,
    borderRadius: 1,
  },

  // ── Mode Chooser (Only Two Buttons) ──
  twoButtonsCenterContainer: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    paddingHorizontal: 24,
    paddingTop: 28,
  },
  twoButtonsFadeWrap: {
    width: '100%',
    alignItems: 'center',
  },
  twoButtonsWrapper: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    gap: 16,
  },
  modeChooserTouch: {
    width: '100%',
  },
  modeChooserCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(20, 20, 19, 0.08)',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  modeIconCirclePrimary: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  modeIconCircleSecondary: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
    borderWidth: 1,
    borderColor: 'rgba(20, 20, 19, 0.08)',
  },
  modeTextContainer: {
    flex: 1,
    minWidth: 140,
  },
  modeCardTitle: {
    fontSize: FontSize.headline,
    fontWeight: '700',
    color: Colors.textPrimary,
    letterSpacing: -0.3,
  },
  modeCardSubtitle: {
    fontSize: FontSize.subhead,
    color: Colors.textTertiary,
    marginTop: 2,
  },

  // ── Classic Fit Gen Styles ──
  studioToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    gap: 8,
  },
  backToModesBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Colors.bgSubtle,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  backToModesBtnText: {
    fontSize: FontSize.footnote,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  layerPillWrap: {
    flexDirection: 'row',
    backgroundColor: 'rgba(20, 20, 19, 0.05)',
    borderRadius: Radii.pill,
    padding: 2,
  },
  layerPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  layerPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  layerPillText: {
    fontSize: FontSize.caption,
    fontWeight: '600',
    color: Colors.textTertiary,
  },
  layerPillTextActive: {
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  filterChipActive: {
    borderColor: 'rgba(20, 20, 19, 0.2)',
  },
  filterChipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  filterChipText: {
    fontSize: FontSize.footnote,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  filterChipTextActive: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  resetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Colors.bgSubtle,
    marginLeft: 'auto',
  },
  resetChipText: {
    fontSize: FontSize.caption,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  canvasScroll: {
    flex: 1,
  },
  canvasContent: {
    paddingTop: 4,
    paddingBottom: 160,
    alignItems: 'center',
  },
  dockWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  floatingDock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 24,
    paddingHorizontal: 8,
    paddingVertical: 6,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    gap: 8,
  },
  dockDiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  dockDiceText: {
    color: '#FFFFFF',
    fontSize: FontSize.footnote,
    fontWeight: '700',
  },
  dockSaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  dockSaveText: {
    fontSize: FontSize.footnote,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  dockWearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  dockWearText: {
    color: '#FFFFFF',
    fontSize: FontSize.footnote,
    fontWeight: '700',
  },
  emptyStudioState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xxl,
    gap: 12,
  },
  emptyStudioIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyStudioTitle: {
    fontSize: FontSize.headline,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  emptyStudioSub: {
    fontSize: FontSize.subhead,
    color: Colors.textTertiary,
    textAlign: 'center',
    lineHeight: 19,
  },

  // ── Lookbook Styles ──
  lookbookScroll: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: 120,
    gap: Spacing.md,
  },
  emptyLookbook: {
    alignItems: 'center',
    marginTop: 80,
    paddingHorizontal: Spacing.xl,
    gap: 8,
  },
  emptyLookbookTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.headline,
    fontWeight: '700',
    marginTop: 6,
  },
  emptyLookbookSub: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    textAlign: 'center',
    lineHeight: 18,
  },
  lookbookCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
    gap: Spacing.md,
    position: 'relative',
    overflow: 'hidden',
  },
  specular: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  lookbookHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  lookbookTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.body,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  lookbookWornMeta: {
    fontSize: FontSize.caption,
    color: Colors.textTertiary,
    marginTop: 1,
  },
  tagWrap: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 5,
  },
  lookbookTagPill: {
    backgroundColor: Colors.bgSubtle,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radii.pill,
  },
  lookbookTagText: {
    color: Colors.textSecondary,
    fontSize: FontSize.caption,
    fontWeight: '600',
  },
  trashBtn: {
    padding: 6,
  },
  collageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  noPiecesText: {
    flexShrink: 1,
    fontSize: FontSize.subhead,
    lineHeight: 18,
    color: Colors.textSecondary,
  },
  collageThumb: {
    width: 68,
    height: 68,
    borderRadius: Radii.md,
    backgroundColor: Colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    overflow: 'hidden',
  },
  collageImage: {
    width: '90%',
    height: '90%',
  },
  lookbookFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.borderGlass,
  },
  availBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
    maxWidth: '100%',
  },
  availDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  availText: {
    fontSize: FontSize.caption,
    fontWeight: '600',
  },
  lookbookActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  openInStudioBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  openInStudioText: {
    color: Colors.textPrimary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  wearLookbookBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  wearLookbookBtnDisabled: {
    backgroundColor: Colors.bgSubtle,
  },
  wearLookbookBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.footnote,
    fontWeight: '700',
  },
  wearLookbookBtnTextDisabled: {
    color: Colors.textTertiary,
  },

  // ── Wear Log Styles ──
  wearLogScroll: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: 120,
    gap: Spacing.sm,
  },
  wearLogCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    gap: 10,
  },
  wearLogHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  wearLogTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.callout,
    fontWeight: '700',
  },
  wearLogDate: {
    color: Colors.textTertiary,
    fontSize: FontSize.footnote,
    marginTop: 1,
  },
  wearLogRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wearLogLocBadge: {
    backgroundColor: Colors.bgSubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  wearLogLocText: {
    color: Colors.textSecondary,
    fontSize: FontSize.caption,
    fontWeight: '600',
  },
  wearLogTrash: {
    padding: 2,
  },
  wearLogThumbsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  wearLogThumb: {
    width: 48,
    height: 48,
    borderRadius: Radii.sm,
    backgroundColor: Colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },

  // ── Modal Styles ──
  filterSectionLabel: {
    fontSize: FontSize.caption,
    fontWeight: '700',
    color: Colors.textTertiary,
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  modalInput: {
    backgroundColor: Colors.bgLayer,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: FontSize.body, // smaller makes iPhones zoom in on focus
    color: Colors.textPrimary,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  tagPresetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 6,
    rowGap: 14, // keeps the 44px tap areas of two rows apart
  },
  tagPresetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: Colors.bgLayer,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  tagPresetBtnActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  tagPresetText: {
    color: Colors.textSecondary,
    fontSize: FontSize.footnote,
    fontWeight: '500',
  },
  tagPresetTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  modalDoneBtn: {
    marginTop: 18,
    backgroundColor: Colors.accent,
    paddingVertical: 13,
    borderRadius: Radii.xl,
    alignItems: 'center',
  },
  modalDoneText: {
    fontSize: FontSize.callout,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
