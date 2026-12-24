import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useWardrobe } from '../context/WardrobeContext';
import { switchTab } from '../utils/tabs';
import { toCloset } from '../utils/destinations';
import ClothingCard from '../components/ClothingCard';
import DiscardDialog from '../components/DiscardDialog';
import PressableScale from '../components/PressableScale';
import Sheet, { SheetHeader, SheetScrollView } from '../components/Sheet';
import Tap from '../components/Tap';
import { Luggage, X } from '../components/AppIcons';
import { Category, isDirtyStatus, isReadyStatus, isSockItem } from '../types/wardrobe';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';

type PackFilter = 'clean' | 'dirty' | 'all';

const PACK_FILTERS: { key: PackFilter; label: string }[] = [
  { key: 'clean', label: 'Clean Clothes' },
  { key: 'dirty', label: 'Worn / Laundry' },
  { key: 'all', label: 'All' },
];

/** Checklist sheet: tick clothes at the current place and move them to the bag. */
export default function PackBagScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { items, currentLocation, getLocationLabel, batchMoveItems, setClosetTab, showToast } = useWardrobe();
  const place = getLocationLabel(currentLocation);
  const bagName = getLocationLabel('in_transit_bag');

  const [open, setOpen] = useState(true);
  const [confirmStop, setConfirmStop] = useState(false);
  const [packFilter, setPackFilter] = useState<PackFilter>('clean');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const packSource = useMemo(
    () => items.filter((it) => it.location === currentLocation),
    [items, currentLocation],
  );
  const packable = useMemo(
    () =>
      packSource.filter((it) =>
        packFilter === 'clean'
          ? !isDirtyStatus(it.status)
          : packFilter === 'dirty'
          ? isDirtyStatus(it.status)
          : true,
      ),
    [packSource, packFilter],
  );
  const selectedCount = packSource.filter((it) => selectedIds.has(it.id)).length;

  /** Returns false when the sheet stays open to ask about ticked clothes. */
  const handleCancel = () => {
    if (selectedCount > 0) {
      setConfirmStop(true);
      return false;
    }
    setOpen(false);
    return true;
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      packable.forEach((it) => next.add(it.id));
      return next;
    });
  };

  // 3-Day Weekend formula: 3 tops + 2 bottoms + 3 underwear + 1 footwear (clean ones here)
  const handleWeekendPreset = () => {
    const cleanHere = packSource.filter((it) => isReadyStatus(it.status));
    const pick = (cat: Category, n: number) =>
      cleanHere
        // Socks share the underwear category but aren't a day's underwear
        .filter((it) => it.category === cat && (cat !== 'underwear' || !isSockItem(it)))
        .slice(0, n);
    const picked = [
      ...pick('tops', 3),
      ...pick('bottoms', 2),
      ...pick('underwear', 3),
      ...pick('footwear', 1),
    ];
    setSelectedIds(new Set(picked.map((it) => it.id)));
    showToast({
      message: `Selected 3-Day Weekend Formula (${picked.length} items)`,
      type: 'info',
    });
  };

  const handleConfirmPack = () => {
    if (!open) return; // already packed, sliding away
    // Only pieces actually at this location can be packed
    const ids = packSource.filter((it) => selectedIds.has(it.id)).map((it) => it.id);
    if (ids.length === 0) {
      showToast({ message: 'Tap clothes to add them to your bag', type: 'warning' });
      return;
    }
    batchMoveItems(ids, 'in_transit_bag');
    showToast({
      message: `Packed ${ids.length} item${ids.length > 1 ? 's' : ''} in ${bagName}`,
      type: 'success',
      to: toCloset('bag'),
      action: {
        label: 'Undo',
        onPress: () => batchMoveItems(ids, currentLocation),
      },
    });
    // Show the bag underneath before this sheet slides away
    setClosetTab('bag');
    switchTab('Closet');
    setOpen(false);
  };

  return (
    <Sheet
      page
      visible={open}
      onClose={handleCancel}
      onClosed={() => navigation.goBack()}
      label="Pack Bag"
      header={
        <SheetHeader title="Pack Bag" subtitle={`Tap what you're bringing from ${place}`}>
          <PressableScale onPress={handleCancel} scaleTo={0.92}>
            <View style={styles.cancelBtn}>
              <X size={13} color={Colors.textSecondary} strokeWidth={2.4} />
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </View>
          </PressableScale>
        </SheetHeader>
      }
      dialogs={
        <DiscardDialog
          visible={confirmStop}
          title="Stop packing?"
          message={`You ticked ${selectedCount} item${selectedCount === 1 ? '' : 's'}. Nothing has moved to your bag yet.`}
          keepLabel="Keep Packing"
          onKeep={() => setConfirmStop(false)}
          onDiscard={() => {
            setConfirmStop(false);
            setOpen(false);
          }}
        />
      }
    >
      <View style={styles.packFilterRow}>
        {PACK_FILTERS.map((f) => {
          const active = f.key === packFilter;
          return (
            <Tap
              key={f.key}
              activeOpacity={0.7}
              onPress={() => setPackFilter(f.key)}
              accessibilityState={{ selected: active }}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {f.label}
              </Text>
            </Tap>
          );
        })}
      </View>

      <View style={styles.quickSelectRow}>
        <Tap onPress={handleSelectAll} activeOpacity={0.7}>
          <Text style={styles.quickSelectText}>Select all ({packable.length})</Text>
        </Tap>
        {selectedCount > 0 && (
          <Tap onPress={() => setSelectedIds(new Set())} activeOpacity={0.7}>
            <Text style={[styles.quickSelectText, { color: Colors.textTertiary }]}>
              Clear
            </Text>
          </Tap>
        )}
        <Tap
          onPress={handleWeekendPreset}
          activeOpacity={0.7}
          style={styles.presetPill}
        >
          <Text style={styles.presetPillText}>3-Day Weekend</Text>
        </Tap>
      </View>

      <FlatList
        data={packable}
        extraData={selectedIds}
        renderScrollComponent={(props) => <SheetScrollView {...props} />}
        keyExtractor={(it) => it.id}
        renderItem={({ item }) => (
          <ClothingCard
            item={item}
            selectable
            selected={selectedIds.has(item.id)}
            onToggleSelect={() => toggleSelect(item.id)}
            delay={0}
            hideLocation
          />
        )}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Text style={styles.sessionEmpty}>
            No {packFilter === 'dirty' ? 'worn or laundry' : packFilter === 'clean' ? 'clean' : ''}{' '}
            clothes at {place}
          </Text>
        }
      />

      <View
        pointerEvents="box-none"
        style={[styles.floatingWrap, { bottom: insets.bottom + 18 }]}
      >
        <PressableScale onPress={handleConfirmPack} scaleTo={0.97}>
          <View style={[styles.floatingBtn, selectedCount === 0 && styles.floatingBtnIdle]}>
            <View style={styles.floatingBtnIcon}>
              <Luggage size={18} color="#FFFFFF" strokeWidth={2.2} />
            </View>
            <Text style={styles.floatingBtnText} numberOfLines={1}>
              {selectedCount === 0
                ? 'Select clothes to pack'
                : `Put ${selectedCount} item${selectedCount > 1 ? 's' : ''} in ${bagName}`}
            </Text>
          </View>
        </PressableScale>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.borderGlassBright,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  cancelBtnText: {
    color: Colors.textSecondary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: Spacing.sm,
  },
  packFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.xs,
  },
  pill: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  pillActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  pillText: {
    color: Colors.textSecondary,
    fontSize: FontSize.subhead,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  pillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  quickSelectRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: Spacing.xl,
  },
  quickSelectText: {
    color: Colors.textSecondary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  presetPill: {
    marginLeft: 'auto',
    backgroundColor: Colors.locBatangasBg,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(29, 78, 216, 0.22)',
  },
  presetPillText: {
    color: Colors.locBatangas,
    fontSize: FontSize.footnote,
    fontWeight: '700',
  },
  sessionEmpty: {
    color: Colors.textTertiary,
    textAlign: 'center',
    marginTop: 40,
    fontSize: FontSize.subhead,
  },
  floatingWrap: {
    position: 'absolute',
    left: Spacing.xl,
    right: Spacing.xl,
  },
  floatingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    backgroundColor: Colors.accent,
    borderRadius: Radii.xl,
    paddingVertical: 15,
    paddingHorizontal: Spacing.lg,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4,
  },
  floatingBtnIdle: {
    backgroundColor: Colors.textTertiary,
  },
  floatingBtnIcon: {
    flexShrink: 0,
  },
  floatingBtnText: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: FontSize.body,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});
