import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Image,
  TextInput,
} from 'react-native';
import Tap from './Tap';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ClothingItem,
  Location,
  Status,
  LOCATION_LABELS,
  STATUS_LABELS,
  STATUS_COLORS,
  CATEGORY_LABELS,
  isSockItem,
  isIntimatesItem,
  getWornCount,
  formatTimes,
  calendarDaysAgo,
} from '../types/wardrobe';
import IntimatesMockupBadge from './IntimatesMockupBadge';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import { useWardrobe } from '../context/WardrobeContext';
import PressableScale from './PressableScale';
import StatusBadge from './StatusBadge';
import { useRewearPrompt } from './RewearPromptModal';
import ConfirmDialog from './ConfirmDialog';
import Sheet, { SheetCloseButton, SheetScrollView } from './Sheet';
import haptics from '../utils/haptics';
import { toCloset, toPiece } from '../utils/destinations';
import {
  CategoryIcon,
  LocationIcon,
  Trash2,
  Edit3,
  Clock,
  Check,
  Copy,
} from './AppIcons';

interface Props {
  item: ClothingItem | null;
  visible: boolean;
  onClose: () => void;
  onEdit?: (item: ClothingItem) => void;
}

const ALL_STATUSES: Status[] = ['clean', 'worn', 'in_laundry'];
const ALL_LOCATIONS: Location[] = ['batangas_dorm', 'calamba_home', 'in_transit_bag'];

const COLOR_MAP: Record<string, string> = {
  white: '#F8F8FA',
  black: '#1C1C1E',
  navy: '#1B2A4A',
  gray: '#8E8E93',
  grey: '#8E8E93',
  khaki: '#C3B091',
  olive: '#6B7C45',
  brown: '#8B5E3C',
  blue: '#3478F6',
  green: '#30D158',
  yellow: '#FFD60A',
  orange: '#FF9F0A',
  pink: '#FF375F',
  purple: '#BF5AF2',
  beige: '#D4C4A8',
};

export function formatRelativeTime(isoString: string | null): string {
  if (!isoString) return 'Never worn yet';
  const diffDays = calendarDaysAgo(isoString);
  if (diffDays <= 0) return 'Worn today';
  if (diffDays === 1) return 'Worn yesterday';
  if (diffDays < 7) return `Worn ${diffDays} days ago`;
  if (diffDays < 30) return `Worn ${Math.floor(diffDays / 7)}w ago`;
  return `Last worn ${new Date(isoString).toLocaleDateString()}`;
}

export default function GarmentDetailSheet({ item, visible, onClose, onEdit }: Props) {
  const insets = useSafeAreaInsets();
  const { updateItem, deleteItem, duplicateItem, showToast, getLocationLabel, wearItemAgain } =
    useWardrobe();
  const { requestWear, rewearModal } = useRewearPrompt();

  // Retain the item so the sheet keeps showing it while it slides away
  const [displayedItem, setDisplayedItem] = useState<ClothingItem | null>(item);
  const [open, setOpen] = useState(false);
  const afterClose = useRef<(() => void) | undefined>(undefined);

  // Active item reference (persists during exit animation even if parent resets prop)
  const activeItem = item ?? displayedItem;

  // Local drafts for fields that can be edited inside the card
  const [draftStatus, setDraftStatus] = useState<Status>(item?.status ?? 'clean');
  const [draftLocation, setDraftLocation] = useState<Location>(item?.location ?? 'batangas_dorm');
  const [notesText, setNotesText] = useState(item?.notes || '');
  const [editingNotes, setEditingNotes] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [showSaveBtn, setShowSaveBtn] = useState(false);
  // Which unsaved-changes prompt is open (in-app dialog, since Alert.alert is a no-op on web)
  const [confirmKind, setConfirmKind] = useState<null | 'close' | 'editFull'>(null);

  // Auto-pop save button animation
  const savePopAnim = useRef(new Animated.Value(0)).current;

  // Track changes against original item
  const hasStatusChanged = !!activeItem && draftStatus !== activeItem.status;
  const hasLocationChanged = !!activeItem && draftLocation !== activeItem.location;
  const hasNotesChanged = !!activeItem && notesText.trim() !== (activeItem.notes || '').trim();
  const hasChanges = hasStatusChanged || hasLocationChanged || hasNotesChanged;
  const changeCount =
    (hasStatusChanged ? 1 : 0) + (hasLocationChanged ? 1 : 0) + (hasNotesChanged ? 1 : 0);

  /** Slides the sheet away, then runs the callback. */
  const animateClose = (callback?: () => void) => {
    afterClose.current = callback;
    setOpen(false);
  };

  useEffect(() => {
    if (visible && item) {
      setDisplayedItem(item);
      setDraftStatus(item.status);
      setDraftLocation(item.location);
      setNotesText(item.notes || '');
      setEditingNotes(false);
      setSavedSuccess(false);
      setShowSaveBtn(false);
      setConfirmKind(null);
      savePopAnim.setValue(0);
      afterClose.current = undefined;
      setOpen(true);
    } else if (!visible) {
      setOpen(false);
    }
  }, [visible, item?.id]);

  // Spring animation for auto-popping the save button beside the close button
  useEffect(() => {
    if (hasChanges) {
      setShowSaveBtn(true);
      Animated.spring(savePopAnim, {
        toValue: 1,
        tension: 320,
        friction: 20,
        useNativeDriver: true,
      }).start();
    } else if (showSaveBtn) {
      Animated.timing(savePopAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start(() => {
        setShowSaveBtn(false);
      });
    }
  }, [hasChanges]);

  // Handle attempt close with unsaved changes prompt
  const handleResetDrafts = () => {
    if (!activeItem) return;
    setDraftStatus(activeItem.status);
    setDraftLocation(activeItem.location);
    setNotesText(activeItem.notes || '');
    setEditingNotes(false);
  };

  /** Saves drafts; returns the patch that was applied (empty when nothing changed). */
  const handleSaveAll = (shouldClose = true): Partial<ClothingItem> => {
    if (!activeItem || !hasChanges) {
      if (shouldClose) animateClose();
      return {};
    }

    const patch: Partial<ClothingItem> = {};
    const changesSummary: string[] = [];

    if (hasStatusChanged) {
      patch.status = draftStatus;
      if (draftStatus === 'worn' && activeItem.status !== 'worn') {
        patch.lastWornAt = new Date().toISOString();
        patch.wearCount = 1;
      } else if (draftStatus === 'clean') {
        // Washed: the wear counter starts over
        patch.wearCount = 0;
      }
      changesSummary.push(`status to ${STATUS_LABELS[draftStatus]}`);
    }

    if (hasLocationChanged) {
      patch.location = draftLocation;
      changesSummary.push(`location to ${getLocationLabel(draftLocation)}`);
    }

    if (hasNotesChanged) {
      patch.notes = notesText.trim();
      changesSummary.push('notes');
    }

    const prevSnapshot: Partial<ClothingItem> = {
      status: activeItem.status,
      wearCount: activeItem.wearCount,
      location: activeItem.location,
      notes: activeItem.notes,
      lastWornAt: activeItem.lastWornAt,
    };

    updateItem(activeItem.id, patch);
    setSavedSuccess(true);

    let toastMessage = `Saved changes to ${activeItem.name}`;
    if (changesSummary.length === 1) {
      if (hasStatusChanged) {
        toastMessage = `Marked as ${STATUS_LABELS[draftStatus]}`;
      } else if (hasLocationChanged) {
        toastMessage = `Moved to ${getLocationLabel(draftLocation)}`;
      } else if (hasNotesChanged) {
        toastMessage = 'Notes updated';
      }
    }

    showToast({
      message: toastMessage,
      type: 'success',
      to: toPiece(activeItem.id),
      action: {
        label: 'Undo',
        onPress: () => updateItem(activeItem.id, prevSnapshot),
      },
    });

    if (shouldClose) {
      setTimeout(() => {
        animateClose();
      }, 60);
    }
    return patch;
  };

  /** Returns false when the sheet stays open to ask about unsaved changes. */
  const handleAttemptClose = () => {
    if (hasChanges) {
      setConfirmKind('close');
      return false;
    }
    animateClose();
    return true;
  };

  const handleEditFull = () => {
    if (!activeItem || !onEdit) return;
    if (hasChanges) {
      setConfirmKind('editFull');
    } else {
      animateClose(() => onEdit(activeItem));
    }
  };

  const confirmActions = (() => {
    if (!activeItem) return [];
    if (confirmKind === 'close') {
      return [
        { label: 'Save & Close', variant: 'primary' as const, onPress: () => { setConfirmKind(null); handleSaveAll(true); } },
        { label: 'Discard Changes', variant: 'destructive' as const, onPress: () => { setConfirmKind(null); handleResetDrafts(); animateClose(); } },
        { label: 'Keep Editing', onPress: () => setConfirmKind(null) },
      ];
    }
    if (confirmKind === 'editFull' && onEdit) {
      return [
        {
          label: 'Save & Edit Full',
          variant: 'primary' as const,
          onPress: () => {
            setConfirmKind(null);
            const patch = handleSaveAll(false);
            // Pass the item exactly as saved (incl. wear count / last worn) to the full editor
            const saved = { ...activeItem, ...patch };
            animateClose(() => onEdit(saved));
          },
        },
        { label: 'Discard & Edit Full', variant: 'destructive' as const, onPress: () => { setConfirmKind(null); handleResetDrafts(); animateClose(() => onEdit(activeItem)); } },
        { label: 'Cancel', onPress: () => setConfirmKind(null) },
      ];
    }
    return [];
  })();

  const handleDuplicate = () => {
    if (!activeItem) return;
    const it = activeItem;
    animateClose(() => {
      duplicateItem(it.id);
    });
  };

  const handleDelete = () => {
    if (!activeItem) return;
    const { id, name } = activeItem;
    animateClose(() => {
      const undo = deleteItem(id);
      showToast({
        message: `Removed ${name}`,
        type: 'info',
        to: toCloset(),
        action: { label: 'Undo', onPress: undo },
      });
    });
  };

  if (!activeItem) return null;

  const swatchColor = COLOR_MAP[activeItem.color.toLowerCase()] ?? '#636366';

  return (
    <Sheet
      typing
      visible={open}
      onClose={handleAttemptClose}
      onClosed={() => {
        afterClose.current?.();
        onClose();
      }}
      label={activeItem.name}
      header={
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Text style={styles.garmentName} numberOfLines={2}>
                {activeItem.name}
              </Text>
              {activeItem.brand && <Text style={styles.garmentBrand}>{activeItem.brand}</Text>}
            </View>
            <View style={styles.headerActions}>
              {showSaveBtn && (
                <Animated.View
                  style={[
                    styles.headerSaveAnim,
                    {
                      opacity: savePopAnim,
                      transform: [
                        {
                          scale: savePopAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.65, 1],
                          }),
                        },
                        {
                          translateX: savePopAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [10, 0],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <PressableScale
                    onPress={() => handleSaveAll(true)}
                    scaleTo={0.93}
                  >
                    <View
                      style={[
                        styles.headerSaveBtn,
                        savedSuccess && styles.headerSaveBtnSuccess,
                      ]}
                    >
                      <Check size={13} color="#FFFFFF" strokeWidth={3} />
                      <Text style={styles.headerSaveBtnText}>
                        {savedSuccess ? 'Saved' : 'Save'}
                      </Text>
                    </View>
                  </PressableScale>
                </Animated.View>
              )}

              <SheetCloseButton onPress={handleAttemptClose} />
            </View>
          </View>
      }
      dialogs={
        <>
          {rewearModal}
          <ConfirmDialog
            visible={confirmKind !== null}
            title="Unsaved changes"
            message={
              confirmKind === 'editFull'
                ? 'Save your edits to this piece before opening the full editor?'
                : `You changed ${changeCount === 1 ? 'one thing' : `${changeCount} things`} on ${activeItem.name}. Save before closing?`
            }
            actions={confirmActions}
            onDismiss={() => setConfirmKind(null)}
          />
        </>
      }
    >
          <SheetScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 16, 32) }]}
            keyboardShouldPersistTaps="handled"
          >
            {/* Garment Hero Row: Image + Tags */}
            <View style={styles.heroRow}>
              <View style={styles.imageFrame}>
                {isIntimatesItem(activeItem) ? (
                  <IntimatesMockupBadge
                    item={activeItem}
                    variant="thumb"
                    size={98}
                    style={{ width: '100%', height: '100%', borderWidth: 0 }}
                  />
                ) : activeItem.imageUrl ? (
                  <Image
                    source={{ uri: activeItem.imageUrl }}
                    style={styles.heroImage}
                    resizeMode="contain"
                  />
                ) : (
                  <CategoryIcon category={isSockItem(activeItem) ? 'socks' : activeItem.category} size={48} color={Colors.textSecondary} />
                )}
              </View>

              <View style={styles.metaCol}>
                <StatusBadge
                  status={draftStatus}
                  wearCount={
                    draftStatus === 'worn'
                      ? activeItem.status === 'worn'
                        ? getWornCount(activeItem)
                        : 1
                      : undefined
                  }
                  size="sm"
                />

                <View style={styles.tagPill}>
                  <CategoryIcon category={activeItem.category} size={13} color={Colors.textSecondary} />
                  <Text style={styles.tagText}>{CATEGORY_LABELS[activeItem.category]}</Text>
                </View>

                <View style={styles.tagPill}>
                  <View style={[styles.swatchDot, { backgroundColor: swatchColor }]} />
                  <Text style={styles.tagText}>{activeItem.color}</Text>
                </View>

                {activeItem.isUniformWhiteTee && (
                  <View style={styles.uniformPill}>
                    <Text style={styles.uniformPillText}>School uniform</Text>
                  </View>
                )}

                <View style={styles.wearHistoryPill}>
                  <Clock size={12} color={Colors.textTertiary} />
                  <Text style={styles.wearHistoryText}>
                    {draftStatus === 'worn' && activeItem.status !== 'worn'
                      ? 'Will be marked worn today'
                      : activeItem.status === 'worn'
                      ? `${formatTimes(getWornCount(activeItem))} since wash · ${formatRelativeTime(activeItem.lastWornAt)}`
                      : formatRelativeTime(activeItem.lastWornAt)}
                  </Text>
                </View>
              </View>
            </View>

            {/* Quick Status Selector */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionLabel}>STATUS</Text>
                {hasStatusChanged && (
                  <View style={styles.editedBadge}>
                    <Text style={styles.editedBadgeText}>edited</Text>
                  </View>
                )}
              </View>
              <View style={styles.statusRow}>
                {ALL_STATUSES.map((st) => {
                  const active = draftStatus === st;
                  const isOriginal = activeItem.status === st;
                  const color = STATUS_COLORS[st];
                  return (
                    <Tap
                      key={st}
                      activeOpacity={0.7}
                      onPress={() => { haptics.selection(); setDraftStatus(st); }}
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.statusBtn,
                        active && {
                          backgroundColor: color + '18',
                          borderColor: color,
                        },
                      ]}
                    >
                      <View style={[styles.statusDot, { backgroundColor: color }]} />
                      <Text
                        style={[
                          styles.statusBtnText,
                          active && { color, fontWeight: '700' },
                        ]}
                      >
                        {STATUS_LABELS[st]}
                      </Text>
                      {active && !isOriginal && (
                        <View style={[styles.changeIndicatorDot, { backgroundColor: color }]} />
                      )}
                    </Tap>
                  );
                })}
              </View>

              {/* Re-wear: only for pieces that are already worn; asks before counting another wear */}
              {activeItem.status === 'worn' && !hasStatusChanged && (
                <PressableScale
                  scaleTo={0.97}
                  onPress={() =>
                    requestWear({
                      items: [activeItem],
                      onConfirm: () => wearItemAgain(activeItem.id),
                    })
                  }
                  style={styles.wearAgainWrap}
                >
                  <View style={styles.wearAgainBtn}>
                    <Clock size={14} color={STATUS_COLORS.worn} />
                    <Text style={styles.wearAgainText}>
                      Wear again · Worn {getWornCount(activeItem) + 1}x
                    </Text>
                  </View>
                </PressableScale>
              )}
            </View>

            {/* Quick Location Selector */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionLabel}>LOCATION</Text>
                {hasLocationChanged && (
                  <View style={styles.editedBadge}>
                    <Text style={styles.editedBadgeText}>edited</Text>
                  </View>
                )}
              </View>
              <View style={styles.locationRow}>
                {ALL_LOCATIONS.map((loc) => {
                  const active = draftLocation === loc;
                  const isBatangas = loc === 'batangas_dorm';
                  const isCalamba = loc === 'calamba_home';
                  const activeBg = isBatangas
                    ? Colors.locBatangas
                    : isCalamba
                    ? Colors.locCalamba
                    : Colors.locInTransit;
                  const isOriginal = activeItem.location === loc;
                  const rawLabel = getLocationLabel(loc);
                  const displayLabel =
                    loc === 'in_transit_bag' && (rawLabel === 'In-Transit Bag' || rawLabel === 'in_transit_bag')
                      ? 'Transit Bag'
                      : rawLabel;

                  return (
                    <Tap
                      key={loc}
                      activeOpacity={0.7}
                      onPress={() => { haptics.selection(); setDraftLocation(loc); }}
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.locBtn,
                        active && { backgroundColor: activeBg, borderColor: activeBg },
                      ]}
                    >
                      <LocationIcon
                        location={loc}
                        size={14}
                        color={active ? '#FFFFFF' : Colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.locBtnText,
                          active && { color: '#FFFFFF', fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {displayLabel}
                      </Text>
                      {active && !isOriginal && (
                        <View style={styles.changeIndicatorDotLight} />
                      )}
                    </Tap>
                  );
                })}
              </View>
            </View>

            {/* Notes Section */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionTitleRow}>
                  <Text style={styles.sectionLabel}>NOTES</Text>
                  {hasNotesChanged && (
                    <View style={styles.editedBadge}>
                      <Text style={styles.editedBadgeText}>edited</Text>
                    </View>
                  )}
                </View>
                {!editingNotes && (
                  <Tap onPress={() => setEditingNotes(true)} accessibilityLabel="Edit notes">
                    <Text style={styles.editNotesLink}>Edit</Text>
                  </Tap>
                )}
              </View>

              {editingNotes ? (
                <View style={styles.notesEditWrap}>
                  <TextInput
                    style={styles.notesInput}
                    value={notesText}
                    onChangeText={setNotesText}
                    accessibilityLabel="Notes"
                    placeholder="Add care tips, size, fabric, or fit notes..."
                    placeholderTextColor={Colors.textTertiary}
                    multiline
                    autoFocus
                  />
                  <View style={styles.notesBtnRow}>
                    <Tap
                      onPress={() => {
                        setNotesText(activeItem.notes || '');
                        setEditingNotes(false);
                      }}
                      style={styles.notesCancelBtn}
                    >
                      <Text style={styles.notesCancelText}>Cancel</Text>
                    </Tap>
                    <Tap
                      onPress={() => setEditingNotes(false)}
                      style={styles.notesSaveBtn}
                    >
                      <Text style={styles.notesSaveText}>Done</Text>
                    </Tap>
                  </View>
                </View>
              ) : (
                <Tap
                  activeOpacity={0.8}
                  onPress={() => setEditingNotes(true)}
                  style={styles.notesBox}
                >
                  <Text
                    style={[
                      styles.notesText,
                      !notesText && styles.notesPlaceholder,
                    ]}
                  >
                    {notesText || 'No notes yet. Tap to add details, sizing, or laundry tips.'}
                  </Text>
                </Tap>
              )}
            </View>

            {/* Action Bar */}
            <View style={styles.actionRow}>
              {onEdit && (
                <PressableScale
                  scaleTo={0.96}
                  onPress={handleEditFull}
                  style={styles.actionBtnEdit}
                >
                  <Edit3 size={15} color={Colors.textPrimary} />
                  <Text style={styles.actionBtnEditText}>Edit</Text>
                </PressableScale>
              )}

              <PressableScale
                scaleTo={0.96}
                onPress={handleDuplicate}
                style={styles.actionBtnDuplicate}
              >
                <Copy size={15} color={Colors.textPrimary} />
                <Text style={styles.actionBtnDuplicateText}>Duplicate</Text>
              </PressableScale>

              <PressableScale
                scaleTo={0.96}
                onPress={handleDelete}
                style={styles.actionBtnDelete}
              >
                <Trash2 size={15} color={Colors.statusMisplaced} />
                <Text style={styles.actionBtnDeleteText}>Delete</Text>
              </PressableScale>
            </View>
          </SheetScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderGlass,
  },
  headerTitleWrap: {
    flex: 1,
    marginRight: Spacing.md,
  },
  garmentName: {
    color: Colors.textPrimary,
    fontSize: FontSize.headline,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  garmentBrand: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    fontWeight: '500',
    marginTop: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    gap: Spacing.md,
  },
  heroRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    alignItems: 'center',
  },
  imageFrame: {
    width: 100,
    height: 100,
    borderRadius: Radii.lg,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroImage: {
    width: '90%',
    height: '90%',
  },
  metaCol: {
    flex: 1,
    gap: 6,
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: Radii.pill,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  swatchDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  tagText: {
    color: Colors.textSecondary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  uniformPill: {
    backgroundColor: Colors.locBatangasBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(29, 78, 216, 0.22)',
  },
  uniformPillText: {
    color: Colors.locBatangas,
    fontSize: FontSize.caption,
    fontWeight: '600',
  },
  wearHistoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
  },
  wearHistoryText: {
    color: Colors.textTertiary,
    fontSize: FontSize.caption,
    fontWeight: '500',
  },
  section: {
    gap: 6,
  },
  wearAgainWrap: {
    alignSelf: 'stretch',
    marginTop: 2,
  },
  wearAgainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(217, 119, 6, 0.4)',
    backgroundColor: 'rgba(217, 119, 6, 0.08)',
  },
  wearAgainText: {
    color: STATUS_COLORS.worn,
    fontSize: FontSize.subhead,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  sectionHeaderRow: {
    zIndex: 1, // keeps "Edit" tappable where it reaches past the row
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionLabel: {
    color: Colors.textTertiary,
    fontSize: FontSize.caption,
    fontWeight: '700',
    letterSpacing: 1,
  },
  editNotesLink: {
    color: Colors.textSecondary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBtnText: {
    color: Colors.textSecondary,
    fontSize: FontSize.caption,
    fontWeight: '500',
  },
  locationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  locBtn: {
    flexGrow: 1,
    maxWidth: '100%',
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    position: 'relative',
    overflow: 'hidden',
  },
  locBtnText: {
    color: Colors.textSecondary,
    fontSize: FontSize.caption,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
  notesBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    minHeight: 54,
    justifyContent: 'center',
  },
  notesText: {
    color: Colors.textPrimary,
    fontSize: FontSize.subhead,
    lineHeight: 18,
  },
  notesPlaceholder: {
    color: Colors.textTertiary,
    fontStyle: 'italic',
  },
  notesEditWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.lg,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.borderGlassBright,
    gap: Spacing.sm,
  },
  notesInput: {
    color: Colors.textPrimary,
    fontSize: FontSize.body, // smaller makes iPhones zoom in on focus
    lineHeight: 20,
    minHeight: 60,
    textAlignVertical: 'top',
    padding: 6,
  },
  notesBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
  },
  notesCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.bgSubtle,
  },
  notesCancelText: {
    color: Colors.textSecondary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  notesSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accent,
  },
  notesSaveText: {
    color: '#FFFFFF',
    fontSize: FontSize.footnote,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderGlass,
  },
  actionBtnEdit: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: Radii.xl,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  actionBtnEditText: {
    color: Colors.textPrimary,
    fontSize: FontSize.subhead,
    fontWeight: '600',
  },
  actionBtnDuplicate: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: Radii.xl,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  actionBtnDuplicateText: {
    color: Colors.textPrimary,
    fontSize: FontSize.subhead,
    fontWeight: '600',
  },
  actionBtnDelete: {
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: Radii.xl,
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.2)',
  },
  actionBtnDeleteText: {
    color: Colors.statusMisplaced,
    fontSize: FontSize.subhead,
    fontWeight: '600',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editedBadge: {
    backgroundColor: 'rgba(217, 119, 6, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(217, 119, 6, 0.28)',
  },
  editedBadgeText: {
    color: Colors.statusWorn,
    fontSize: FontSize.caption,
    fontWeight: '700',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },
  changeIndicatorDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginLeft: 1,
  },
  changeIndicatorDotLight: {
    position: 'absolute',
    top: 5,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerSaveAnim: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerSaveBtn: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 13,
    borderRadius: 16,
    backgroundColor: Colors.accent,
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 5,
    elevation: 3,
  },
  headerSaveBtnSuccess: {
    backgroundColor: Colors.statusClean,
    shadowColor: Colors.statusClean,
  },
  headerSaveBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.footnote,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});
