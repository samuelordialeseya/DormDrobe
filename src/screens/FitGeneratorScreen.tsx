import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
} from 'react-native';
import Tap from '../components/Tap';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useNavigationState, useRoute } from '@react-navigation/native';
import { useWardrobe } from '../context/WardrobeContext';
import { BackLevel, useBackLayer } from '../utils/backLayers';
import { useScrollToTopOnTab } from '../utils/tabs';
import { useToastLift } from '../components/SonnerToast';
import FitBoard, { useFit } from '../components/FitBoard';
import WearWizardFlow from '../components/WearWizardFlow';
import { useRewearPrompt } from '../components/RewearPromptModal';
import PressableScale from '../components/PressableScale';
import FadeSlideIn from '../components/FadeSlideIn';
import LiquidGlassLocationSwitch from '../components/LiquidGlassLocationSwitch';
import ScreenHeader from '../components/ScreenHeader';
import {
  SavedOutfit,
  ClothingItem,
  isSockItem,
  isIntimatesItem,
  calendarDaysAgo,
} from '../types/wardrobe';
import IntimatesMockupBadge from '../components/IntimatesMockupBadge';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import {
  Bookmark,
  Trash2,
  Clock,
  CategoryIcon,
  Shuffle,
  Sparkles,
  ChevronRight,
} from '../components/AppIcons';

type TabType = 'dress_me' | 'lookbook' | 'wear_log';
type DressMeMode = 'choose' | 'guided' | 'fit_gen';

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
    deleteSavedOutfit,
    logOutfitWorn,
    deleteWearLog,
    showToast,
    getLocationLabel,
  } = useWardrobe();
  const { requestWear, rewearModal } = useRewearPrompt();

  // Top sub-tabs: Get Dressed, Lookbook, Wear Log
  const [activeTab, setActiveTab] = useState<TabType>('dress_me');

  // Get Dressed first asks which way: step by step, or by hand on the board
  const [dressMeMode, setDressMeMode] = useState<DressMeMode>('choose');
  const fit = useFit();

  // Loaded outfit from Lookbook for Guided Fit review
  const [loadedOutfit, setLoadedOutfit] = useState<SavedOutfit | null>(null);

  // The tab itself, not whether a sheet covers it: its Back step must outlive the sheet
  const onThisTab = useNavigationState((state) => state.routes[state.index].name === 'FitGen');
  const inFitGen = activeTab === 'dress_me' && dressMeMode === 'fit_gen';
  useBackLayer(onThisTab && inFitGen, BackLevel.task, () => setDressMeMode('choose'));
  useToastLift(onThisTab && inFitGen && items.length > 0 ? 60 : 0); // clears the Shuffle and Wear buttons
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useScrollToTopOnTab(scrollRef);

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

  const handleExitGuidedFit = () => {
    setIsWearWizardSession(false);
    setDressMeMode('choose');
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

  // Fit Gen has the whole screen too, above the tab bar
  if (inFitGen) {
    return (
      <View style={styles.container}>
        <SafeAreaView style={styles.safe} edges={['top']}>
          <FitBoard
            fit={fit}
            scrollRef={scrollRef}
            onClose={() => setDressMeMode('choose')}
            onAddClothes={() => navigation.navigate('Add')}
            // All clean → logs straight away. Any already-worn piece → asks first.
            onWear={(pieces) => {
              if (pieces.length === 0) {
                showToast({ message: 'No items selected to wear', type: 'warning' });
                return;
              }
              requestWear({ items: pieces, onConfirm: () => logOutfitWorn(pieces.map((p) => p.id), 'Fit Gen') });
            }}
          />
        </SafeAreaView>
        {rewearModal}
      </View>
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
        {activeTab === 'dress_me' && dressMeMode === 'choose' && (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[styles.twoButtonsCenterContainer, { paddingBottom: insets.bottom + 100 }]}
          >
            <FadeSlideIn delay={40} fromY={12} style={styles.twoButtonsFadeWrap}>
              <View style={styles.twoButtonsWrapper}>
                {([
                  { title: 'Guided Fit', note: 'Pick one piece at a time, step by step', Icon: Sparkles, start: handleSelectGuidedFit },
                  { title: 'Fit Gen', note: 'Mix it yourself: shuffle and swipe', Icon: Shuffle, start: () => setDressMeMode('fit_gen') },
                ]).map(({ title, note, Icon, start }) => (
                  <PressableScale key={title} onPress={start} scaleTo={0.97} style={styles.modeChooserTouch}>
                    <View style={styles.modeChooserCard}>
                      <View style={styles.modeIconCirclePrimary}>
                        <Icon size={24} color="#FFFFFF" />
                      </View>
                      <View style={styles.modeTextContainer}>
                        <Text style={styles.modeCardTitle}>{title}</Text>
                        <Text style={styles.modeCardSubtitle}>{note}</Text>
                      </View>
                      <ChevronRight size={18} color={Colors.textTertiary} strokeWidth={2.4} />
                    </View>
                  </PressableScale>
                ))}
              </View>
            </FadeSlideIn>
          </ScrollView>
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
                  Shuffle in Fit Gen or complete Guided Fit and save your favorites to bookmark them.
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
});
