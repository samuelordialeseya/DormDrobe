import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Image,
  ScrollView,
  TouchableWithoutFeedback,
} from 'react-native';
import {
  ClothingItem,
  Location,
  getWornCount,
  formatStatusLabel,
  formatTimes,
  isIntimatesItem,
  isSockItem,
} from '../types/wardrobe';
import { Colors, Radii, Spacing } from '../theme/theme';
import { useWardrobe } from '../context/WardrobeContext';
import { BackLevel, useBackLayer } from '../utils/backLayers';
import PressableScale from './PressableScale';
import IntimatesMockupBadge from './IntimatesMockupBadge';
import { CategoryIcon, AlertTriangle } from './AppIcons';

interface PromptProps {
  visible: boolean;
  /**
   * 'worn'        → the already-worn pieces the user is about to wear again
   * 'unavailable' → pieces that are in the laundry or at another place
   */
  mode?: 'worn' | 'unavailable';
  items: ClothingItem[];
  /** For 'unavailable' mode: why each piece can't be worn right now */
  reasonFor?: (item: ClothingItem) => string;
  onConfirm: () => void;
  onSendToLaundry: () => void;
  onCancel: () => void;
}

/**
 * "This piece has been worn X times — are you sure?" dialog.
 * Only ever shown for pieces that are already Worn; clean pieces never trigger it.
 */
export function RewearPromptModal({
  visible,
  mode = 'worn',
  items,
  reasonFor,
  onConfirm,
  onSendToLaundry,
  onCancel,
}: PromptProps) {
  useBackLayer(visible, BackLevel.dialog, onCancel);
  const isSingle = items.length === 1;
  const single = isSingle ? items[0] : null;
  const singleCount = single ? getWornCount(single) : 0;
  const isUnavailable = mode === 'unavailable';

  const title = isUnavailable
    ? single
      ? `${single.name} isn't here`
      : `${items.length} pieces aren't available`
    : single
    ? `Worn ${formatTimes(singleCount)} already`
    : `${items.length} pieces already worn`;

  const body = isUnavailable
    ? single
      ? `It's ${reasonFor?.(single).toLowerCase() ?? 'not available'} right now. Wear it anyway?`
      : 'Some pieces in this outfit are in the laundry or at another place. Wear the outfit anyway?'
    : single
    ? `${single.name} has been worn ${formatTimes(singleCount)} since its last wash. Are you sure you want to wear it again?`
    : 'These pieces have been worn since their last wash. Are you sure you want to wear them again?';

  const confirmLabel = isUnavailable
    ? 'Wear anyway'
    : single
    ? 'Yes, wear it again'
    : 'Yes, wear them again';
  const confirmSub = !isUnavailable && single ? `Becomes Worn · ${singleCount + 1}x` : null;
  const laundryLabel = single ? 'Send to laundry instead' : 'Send worn pieces to laundry';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} aria-label={title}>
      <View style={styles.overlay}>
        <TouchableWithoutFeedback onPress={onCancel} focusable={false}>
          <View style={styles.backdrop} />
        </TouchableWithoutFeedback>

        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <AlertTriangle size={20} color={Colors.statusWorn} strokeWidth={2.4} />
          </View>

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>{body}</Text>

          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
          >
            {items.map((it) => (
              <View key={it.id} style={styles.row}>
                <View style={styles.thumb}>
                  {isIntimatesItem(it) ? (
                    <IntimatesMockupBadge item={it} variant="thumb" size={40} />
                  ) : it.imageUrl ? (
                    <Image source={{ uri: it.imageUrl }} style={styles.thumbImg} resizeMode="contain" />
                  ) : (
                    <CategoryIcon
                      category={isSockItem(it) ? 'socks' : it.category}
                      size={20}
                      color={Colors.textSecondary}
                    />
                  )}
                </View>
                <Text style={styles.rowName} numberOfLines={1}>
                  {it.name}
                </Text>
                <View style={[styles.countPill, isUnavailable && styles.reasonPill]}>
                  <Text style={[styles.countPillText, isUnavailable && styles.reasonPillText]}>
                    {isUnavailable
                      ? reasonFor?.(it) ?? 'Unavailable'
                      : formatStatusLabel('worn', getWornCount(it))}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>

          <PressableScale onPress={onConfirm} scaleTo={0.97} style={styles.fullWidth}>
            <View style={styles.primaryBtn}>
              <Text style={styles.primaryText}>{confirmLabel}</Text>
              {confirmSub && <Text style={styles.primarySub}>{confirmSub}</Text>}
            </View>
          </PressableScale>

          {!isUnavailable && (
            <PressableScale onPress={onSendToLaundry} scaleTo={0.97} style={styles.fullWidth}>
              <View style={styles.secondaryBtn}>
                <Text style={styles.secondaryText}>{laundryLabel}</Text>
              </View>
            </PressableScale>
          )}

          <PressableScale onPress={onCancel} scaleTo={0.96} style={styles.cancelWrap}>
            <Text style={styles.cancelText}>Cancel</Text>
          </PressableScale>
        </View>
      </View>
    </Modal>
  );
}

interface RewearRequest {
  /** Pieces about to be worn. Only the ones already Worn are shown in the prompt. */
  items: ClothingItem[];
  /** The user confirmed (or nothing needed confirming). Runs the actual wear action. */
  onConfirm: () => void;
  /** Called after worn pieces were sent to laundry instead (ids of those pieces). */
  onSentToLaundry?: (ids: string[]) => void;
  /** Called when the user backs out. */
  onCancel?: () => void;
  /** Worn pieces the user already confirmed earlier (skip the re-wear question for them). */
  confirmedWornIds?: Set<string>;
}

/**
 * Shared re-wear confirmation for every place a piece can be worn
 * (Guided Fit, Fit Gen, Lookbook, Closet card, detail sheet).
 *
 * - Any piece in the laundry, misplaced, or at another place → "isn't available" prompt first.
 * - Any piece already Worn → re-wear prompt.
 * - Otherwise `onConfirm` runs straight away, no prompt.
 *
 * Render `rewearModal` once in the calling component.
 */
export function useRewearPrompt() {
  const { batchSetStatusByIds, currentLocation, getLocationLabel } = useWardrobe();
  const [pending, setPending] = useState<RewearRequest | null>(null);
  const [mode, setMode] = useState<'worn' | 'unavailable'>('worn');
  // Keep the last request around so the fade-out doesn't flash an empty dialog
  const [shown, setShown] = useState<ClothingItem[]>([]);

  // A piece is wearable "here" if it is at the current place or in the bag the user carries.
  const unavailableReason = useCallback(
    (it: ClothingItem): string | null => {
      if (it.status === 'in_laundry' || it.status === 'drying') return 'In Laundry';
      if (it.status === 'misplaced') return 'Misplaced';
      if (it.location !== currentLocation && it.location !== 'in_transit_bag') {
        return `At ${getLocationLabel(it.location as Location)}`;
      }
      return null;
    },
    [currentLocation, getLocationLabel],
  );

  const wornNeedingConfirm = (req: RewearRequest) =>
    uniqueById(req.items).filter(
      (it) => it.status === 'worn' && !req.confirmedWornIds?.has(it.id),
    );

  // Second step: the re-wear question (or run straight away)
  const continueToWornCheck = useCallback((req: RewearRequest) => {
    const worn = wornNeedingConfirm(req);
    if (worn.length === 0) {
      setPending(null);
      req.onConfirm();
      return;
    }
    setMode('worn');
    setShown(worn);
    setPending(req);
  }, []);

  const requestWear = useCallback(
    (req: RewearRequest) => {
      const unavailable = uniqueById(req.items).filter((it) => unavailableReason(it) !== null);
      if (unavailable.length > 0) {
        setMode('unavailable');
        setShown(unavailable);
        setPending(req);
        return;
      }
      continueToWornCheck(req);
    },
    [unavailableReason, continueToWornCheck],
  );

  const close = useCallback(() => setPending(null), []);

  const handleConfirm = useCallback(() => {
    const req = pending;
    if (!req) return;
    if (mode === 'unavailable') {
      continueToWornCheck(req);
      return;
    }
    setPending(null);
    req.onConfirm();
  }, [pending, mode, continueToWornCheck]);

  const handleLaundry = useCallback(() => {
    const req = pending;
    setPending(null);
    if (!req) return;
    const wornIds = wornNeedingConfirm(req).map((it) => it.id);
    batchSetStatusByIds(
      wornIds,
      'in_laundry',
      wornIds.length === 1
        ? `${req.items.find((it) => it.id === wornIds[0])?.name ?? 'Piece'} moved to Laundry`
        : `Moved ${wornIds.length} worn pieces to Laundry`,
    );
    req.onSentToLaundry?.(wornIds);
  }, [pending, batchSetStatusByIds]);

  const handleCancel = useCallback(() => {
    const req = pending;
    close();
    req?.onCancel?.();
  }, [pending, close]);

  const rewearModal = (
    <RewearPromptModal
      visible={!!pending}
      mode={mode}
      items={shown}
      reasonFor={(it) => unavailableReason(it) ?? 'Unavailable'}
      onConfirm={handleConfirm}
      onSendToLaundry={handleLaundry}
      onCancel={handleCancel}
    />
  );

  return { requestWear, rewearModal };
}

function uniqueById(list: ClothingItem[]): ClothingItem[] {
  const seen = new Set<string>();
  return list.filter((it) => (seen.has(it.id) ? false : (seen.add(it.id), true)));
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(20, 20, 19, 0.5)',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.bgBase,
    borderRadius: Radii.xxl,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.md,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 12,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(217, 119, 6, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  body: {
    color: Colors.textTertiary,
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: Spacing.lg,
  },
  listScroll: {
    alignSelf: 'stretch',
    maxHeight: 190,
    marginBottom: Spacing.lg,
  },
  list: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    padding: 8,
  },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: Colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: {
    width: '90%',
    height: '90%',
  },
  rowName: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  countPill: {
    backgroundColor: 'rgba(217, 119, 6, 0.12)',
    borderRadius: Radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  countPillText: {
    color: Colors.statusWorn,
    fontSize: 11,
    fontWeight: '700',
  },
  reasonPill: {
    backgroundColor: 'rgba(2, 132, 199, 0.10)',
  },
  reasonPillText: {
    color: Colors.statusLaundry,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  primaryBtn: {
    backgroundColor: Colors.accent,
    borderRadius: Radii.pill,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  primarySub: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
  },
  secondaryBtn: {
    marginTop: 8,
    backgroundColor: 'rgba(2, 132, 199, 0.08)',
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(2, 132, 199, 0.3)',
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: Colors.statusLaundry,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  cancelWrap: {
    alignItems: 'center',
    paddingVertical: 14,
    alignSelf: 'stretch',
  },
  cancelText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
});
