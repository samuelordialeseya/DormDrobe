import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import app from '../../app.json';
import { useWardrobe } from '../context/WardrobeContext';
import { DEFAULT_LOCATION_NAMES, Location } from '../types/wardrobe';
import { useScrollToTopOnTab } from '../utils/tabs';
import { tabBarTop } from '../utils/tabBar';
import { toCloset, toSettings } from '../utils/destinations';
import { restartApp } from '../utils/backLayers';
import { AppStorage, isStoragePersisted, requestPersistentStorage } from '../utils/storage';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import ScreenHeader from '../components/ScreenHeader';
import PressableScale from '../components/PressableScale';
import Sheet, { SheetCloseButton, SheetHeader, SheetScrollView, SheetTextInput } from '../components/Sheet';
import { ScreenDialog } from '../components/ConfirmDialog';
import DormDrobeLogo from '../components/DormDrobeLogo';
import { ToastConfig } from '../components/SonnerToast';
import { ChevronRight, LocationIcon } from '../components/AppIcons';

const isWeb = Platform.OS === 'web';
const LARGE_BACKUP = 100 * 1024 * 1024;

interface Place {
  location: Location;
  label: string;
  color: string;
  example: string;
}
const PLACES: Place[] = [
  { location: 'batangas_dorm', label: 'Dorm', color: Colors.locBatangas, example: 'e.g. Batangas Dorm, Taft Condo, UP Dorm' },
  { location: 'calamba_home', label: 'Home', color: Colors.locCalamba, example: 'e.g. Calamba Home, Family House, Cavite Home' },
  { location: 'in_transit_bag', label: 'Bag', color: Colors.locInTransit, example: 'e.g. In-Transit Bag, Weekend Duffel' },
];

type Message = Omit<ToastConfig, 'id'>;
type Question = 'restore' | 'sample' | 'clear' | 'erase';

export default function SettingsScreen() {
  const {
    items,
    countItems,
    exportBackup,
    restoreBackup,
    showToast,
    locationNames,
    updateLocationNames,
    getLocationLabel,
    clearAllData,
    resetToSeedData,
  } = useWardrobe();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useScrollToTopOnTab(scrollRef);

  // ── Place names ──────────────────────────────────────────────────
  const [place, setPlace] = useState(PLACES[0]);
  const [renameOpen, setRenameOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [renameFailed, setRenameFailed] = useState(false);

  const startRename = (next: Place) => {
    setPlace(next);
    setDraft(locationNames[next.location]);
    setRenameFailed(false);
    setRenameOpen(true);
  };

  const isSaving = useRef(false);

  // Stays open while saving, so a slow save can't close the next place's sheet
  const closeRename = () => {
    if (isSaving.current) return false;
    setRenameOpen(false);
  };

  const saveName = async () => {
    if (isSaving.current) return;
    isSaving.current = true;
    try {
      await updateLocationNames({ [place.location]: draft.trim() || DEFAULT_LOCATION_NAMES[place.location] });
    } catch {
      setRenameFailed(true); // said in the sheet, which would cover a message
      return;
    } finally {
      isSaving.current = false;
    }
    setRenameOpen(false);
    showToast({ message: 'Place name saved!', type: 'success', to: toSettings });
  };

  // ── Counts ───────────────────────────────────────────────────────
  const [piecesOpen, setPiecesOpen] = useState(false);

  // ── Protected storage ────────────────────────────────────────────
  const [isPersisted, setIsPersisted] = useState(false);
  useEffect(() => {
    isStoragePersisted().then(setIsPersisted);
  }, []);

  const protectStorage = async () => {
    const granted = await requestPersistentStorage();
    setIsPersisted(granted);
    showToast(granted
      ? { message: 'Protected Storage is on. Keep a backup too.', type: 'success', to: toSettings }
      : { message: 'Your browser left Protected Storage off. Keep a backup.', type: 'info', to: toSettings });
  };

  // ── Backup ───────────────────────────────────────────────────────
  const [isExporting, setIsExporting] = useState(false);

  const handleExportBackup = async () => {
    try {
      setIsExporting(true);
      const jsonStr = await exportBackup();
      const now = new Date();
      const dateStr = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
      const filename = `dormdrobe_backup_${dateStr}.json`;

      if (isWeb) {
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        // Safari can still be reading the file right after click()
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        showToast({ message: `Backup downloading: ${filename}`, type: 'success', to: toSettings });
      } else {
        await Share.share({
          message: jsonStr,
          title: filename,
        });
        showToast({ message: 'Wardrobe backup generated!', type: 'success', to: toSettings });
      }
    } catch (err: any) {
      showToast({ message: `Export failed: ${err?.message || 'could not export wardrobe backup.'}`, type: 'warning', to: toSettings });
    } finally {
      setIsExporting(false);
    }
  };

  const [backup, setBackup] = useState<File | null>(null);

  const chooseBackup = () => {
    if (!isWeb) {
      Alert.alert(
        'Restore on Mobile',
        'To restore a backup file, please open DormDrobe in Safari or Chrome and use Restore from Backup in Settings.',
      );
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      setBackup(file);
      setQuestion('restore');
    };
    input.click();
  };

  const restore = async (file: File): Promise<Message> => {
    try {
      const res = await restoreBackup(await file.text());
      if (!res.success) return { message: `Restore failed: ${res.error || 'invalid backup file.'}`, type: 'warning', to: toSettings };
      const left = res.droppedPhotos;
      return {
        message: `Restored ${res.count} garment${res.count === 1 ? '' : 's'}` + (left
          ? `. ${left} photo${left > 1 ? 's were' : ' was'} stored outside the backup and left out.` : ''),
        type: left ? 'warning' : 'success',
        to: toCloset(),
        duration: left ? 9000 : undefined,
      };
    } catch (err: any) {
      return { message: `Couldn't read that file: ${err?.message || 'unknown error'}`, type: 'warning', to: toSettings };
    }
  };

  // ── Questions before anything is replaced or deleted ─────────────
  const [question, setQuestion] = useState<Question | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  /** `run` returns what to say afterwards, or nothing when the app starts afresh. */
  const questions: Record<Question, { title: string; message: string; confirm: string; run: () => Promise<Message | void> }> = {
    restore: {
      title: 'Restore This Backup?',
      message: `This replaces your clothes, photos, outfits, wear history and place names with "${backup?.name}". Export a backup first to keep the current data.`
        + (backup && backup.size > LARGE_BACKUP
          ? ' This file is over 100 MB. Continue only if you created it and your device has enough memory.' : ''),
      confirm: 'Restore',
      run: () => restore(backup!),
    },
    sample: {
      title: 'Load Sample Wardrobe?',
      message: 'This replaces your clothes, photos, outfits and wear history with samples. Your place names stay. Export a backup first to keep the current data.',
      confirm: 'Yes, Load Samples',
      run: async () => {
        await resetToSeedData();
        return { message: 'Sample wardrobe loaded.', type: 'success', to: toCloset() };
      },
    },
    clear: {
      title: 'Clear All Wardrobe Data?',
      message: 'This removes your clothes, photos, outfits and wear history. Your place names stay. Export a backup first to keep the current data.',
      confirm: 'Yes, Clear All',
      run: async () => {
        await clearAllData();
        return { message: 'Wardrobe cleared to 0 items.', type: 'info', to: toCloset() };
      },
    },
    erase: {
      title: 'Delete All Local Data?',
      message: 'Export a backup first. This permanently removes your wardrobe, photos, history, place names, preferences and terms acknowledgment from this browser. Downloaded files remain.',
      confirm: 'Delete All',
      run: async () => {
        await AppStorage.erase();
        restartApp();
      },
    },
  };
  const asked = question && questions[question];

  const answerYes = async () => {
    if (!asked) return;
    setIsWorking(true);
    let result: Message | void;
    try {
      result = await asked.run();
    } catch (err: any) {
      result = { message: err?.message || 'Action failed', type: 'warning', to: toSettings };
    }
    if (!result) return;
    setIsWorking(false);
    setQuestion(null);
    showToast(result);
  };

  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top']}>
        {/* Anchored header: never scrolls away */}
        <ScreenHeader title="Settings" subtitle="Your wardrobe, privacy and support" inset={Spacing.lg} />

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.scroll, { paddingBottom: tabBarTop(insets.bottom) + Spacing.xxl }]}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        >
          <Group title="Places">
            {PLACES.map((p) => (
              <Row
                key={p.location}
                icon={<LocationIcon location={p.location} size={20} color={p.color} />}
                label={p.label}
                value={getLocationLabel(p.location)}
                onPress={() => startRename(p)}
              />
            ))}
          </Group>

          <Group
            title="Your Wardrobe"
            note="Backups are unencrypted and can contain your photos, so keep them private. Restoring replaces your current wardrobe."
          >
            <Row label="Pieces" value={items.length} onPress={() => setPiecesOpen(true)} />
            <Row label="Export Backup" value={isExporting ? 'Exporting…' : undefined} onPress={handleExportBackup} />
            <Row label="Restore from Backup" onPress={chooseBackup} />
          </Group>

          <Group
            title="Privacy"
            note={
              isWeb
                ? 'Clearing browser data can erase your closet. Export a backup now and then, and before switching devices.'
                : 'Export a backup before switching devices.'
            }
          >
            <Row
              label="Stays on This Device"
              detail="Photos, clothes, places and wear logs"
            />
            {isWeb && (
              <Row
                label="Protected Storage"
                detail="Helps keep your closet when space is low"
                value={isPersisted ? 'On' : 'Turn On'}
                button={!isPersisted}
                onPress={protectStorage}
                chevron={false}
              />
            )}
            {isWeb && <Row label="Privacy Policy" href="/privacy" />}
            {isWeb && <Row label="Terms of Service" href="/terms" />}
          </Group>

          {isWeb && (
            <>
              <Group title="Help">
                <Row label="Installation Guide & FAQs" href="/support" />
                <Row label="Report a Problem" href="/support#contact" />
                <Row
                  label="Check for Updates"
                  value={app.expo.version}
                  onPress={() => window.dispatchEvent(new Event('dormdrobe:update'))}
                  chevron={false}
                />
              </Group>

              <Group title="About">
                <Row label="About DormDrobe" href="/about" />
                <Row label="Open-Source Licenses" href="/licenses" />
              </Group>
            </>
          )}

          <Group
            title="Danger Zone"
            note="Export a backup first. Clear Wardrobe keeps your place names. Downloaded backups must be deleted separately."
          >
            <Row label="Load Sample Wardrobe" onPress={() => setQuestion('sample')} chevron={false} />
            <Row label="Clear Wardrobe" onPress={() => setQuestion('clear')} chevron={false} danger />
            {isWeb && <Row label="Delete All Local Data" onPress={() => setQuestion('erase')} chevron={false} danger />}
          </Group>

          <View style={styles.brand}>
            <DormDrobeLogo size={44} />
            <Text style={styles.brandName}>DormDrobe</Text>
            <Text style={styles.brandText}>For life between home and dorm</Text>
            <Text style={styles.brandText}>Made by Samuel Ordiales</Text>
            {!isWeb && <Text style={styles.brandText}>Version {app.expo.version}</Text>}
          </View>
        </ScrollView>
      </SafeAreaView>

      <Sheet
        visible={renameOpen}
        typing
        onClose={closeRename}
        label={`${place.label} Name`}
        header={
          <SheetHeader title={`${place.label} Name`}>
            <SheetCloseButton onPress={closeRename} />
          </SheetHeader>
        }
      >
        <SheetScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: Spacing.xs, paddingHorizontal: Spacing.xl, paddingBottom: insets.bottom + Spacing.xl }}
        >
          <SheetTextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            accessibilityLabel={`${place.label} name`}
            placeholder={place.example}
            placeholderTextColor={Colors.textTertiary}
            returnKeyType="done"
            onSubmitEditing={saveName}
          />
          {renameFailed && (
            <Text style={styles.error} accessibilityRole="alert">
              Couldn't save this name. Please try again.
            </Text>
          )}
          <PressableScale onPress={saveName} style={styles.saveBtn}>
            <Text style={styles.saveText}>Save</Text>
          </PressableScale>
        </SheetScrollView>
      </Sheet>

      <Sheet
        visible={piecesOpen}
        onClose={() => setPiecesOpen(false)}
        label="Pieces"
        header={
          <SheetHeader title="Pieces">
            <SheetCloseButton onPress={() => setPiecesOpen(false)} />
          </SheetHeader>
        }
      >
        <SheetScrollView contentContainerStyle={{ paddingHorizontal: Spacing.xl, paddingBottom: insets.bottom + Spacing.xl }}>
          <Group>
            <Row label="Total Pieces" value={items.length} valueColor={Colors.textPrimary} />
            <Row label="Clean & Ready" value={countItems({ status: 'clean' })} valueColor={Colors.statusClean} />
            <Row
              label="Needs Wash"
              value={countItems({ status: 'worn' }) + countItems({ status: 'in_laundry' })}
              valueColor={Colors.statusWorn}
            />
          </Group>
          <Group title="By Place">
            {PLACES.map((p) => (
              <Row
                key={p.location}
                icon={<LocationIcon location={p.location} size={20} color={p.color} />}
                label={getLocationLabel(p.location)}
                value={countItems({ location: p.location })}
                valueColor={p.color}
              />
            ))}
          </Group>
        </SheetScrollView>
      </Sheet>

      {asked && (
        <ScreenDialog
          visible
          busy={isWorking}
          title={asked.title}
          message={asked.message}
          actions={[
            { label: 'Cancel', variant: 'primary', onPress: () => setQuestion(null) },
            { label: isWorking ? 'Working…' : asked.confirm, variant: 'destructive', onPress: answerYes },
          ]}
          onDismiss={() => setQuestion(null)}
        />
      )}
    </View>
  );
}

/** A titled card of rows, with an optional note underneath. */
function Group({ title, note, children }: { title?: string; note?: string; children: React.ReactNode }) {
  const rows = React.Children.toArray(children);
  return (
    <View style={styles.group}>
      {title && (
        <Text style={styles.groupTitle} accessibilityRole="header" {...({ 'aria-level': 2 } as object)}>
          {title}
        </Text>
      )}
      {rows.length > 0 && (
        <View style={styles.groupCard}>
          {rows.map((row, i) => (
            <View key={i} style={i > 0 && styles.divider}>
              {row}
            </View>
          ))}
        </View>
      )}
      {note && <Text style={styles.groupNote}>{note}</Text>}
    </View>
  );
}

interface RowProps {
  label: string;
  /** A short explanation under the label. */
  detail?: string;
  value?: string | number;
  valueColor?: string;
  icon?: React.ReactNode;
  onPress?: () => void;
  /** Opens a page of the website, so web only. */
  href?: string;
  /** Off for rows that do their work right here instead of opening something. */
  chevron?: boolean;
  /** Draws the value as a small button, for something waiting to be turned on. */
  button?: boolean;
  danger?: boolean;
}

/** One line of a group. Tappable when it has `onPress` or `href`. */
function Row({ label, detail, value, valueColor, icon, onPress, href, chevron = true, button, danger }: RowProps) {
  const tappable = !!(onPress || href);
  const words = typeof value === 'string' && !detail; // may be long, so it gives way instead of the label
  const content = (
    <>
      {icon && <View style={styles.fixed}>{icon}</View>}
      {detail ? (
        <View style={styles.fill}>
          <Text style={styles.rowLabel}>{label}</Text>
          <Text style={styles.rowDetail}>{detail}</Text>
        </View>
      ) : (
        <Text style={[styles.rowLabel, !words && styles.fill, danger && styles.rowLabelDanger]} numberOfLines={2}>
          {label}
        </Text>
      )}
      {button ? (
        <View style={styles.rowButton}>
          <Text style={styles.rowButtonText}>{value}</Text>
        </View>
      ) : value !== undefined && (
        <Text
          style={[styles.rowValue, words ? styles.fill : styles.fixed, valueColor !== undefined && { color: valueColor, fontWeight: '700' }]}
          numberOfLines={1}
        >
          {value}
        </Text>
      )}
      {tappable && chevron && <ChevronRight size={14} color={Colors.textInactive} />}
    </>
  );
  if (!tappable) {
    return (
      <View accessible style={styles.row}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={href ? 'link' : 'button'}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      {...(href ? ({ href } as object) : null)}
    >
      {content}
    </Pressable>
  );
}

/** Lines titles and notes up with the text in the rows: the row's padding and the card's border. */
const TEXT_INSET = Spacing.lg + 1;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bgBase },
  safe: { flex: 1 },
  fill: { flex: 1, minWidth: 0 },
  fixed: { flexShrink: 0 },
  scroll: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },

  // ── Groups and rows ──
  group: {
    marginBottom: Spacing.xxl, // clearly more than the gap to a group's own title and note
  },
  groupTitle: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    fontWeight: '600',
    marginHorizontal: TEXT_INSET,
    marginBottom: Spacing.sm,
  },
  groupCard: {
    backgroundColor: Colors.bgLayer,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  groupNote: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    lineHeight: 18,
    marginHorizontal: TEXT_INSET,
    marginTop: Spacing.sm,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: Colors.borderGlass,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 52,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderRadius: Radii.lg, // same as the card, so neither the highlight nor the focus ring pokes out
  },
  rowPressed: {
    backgroundColor: Colors.bgSubtle,
  },
  rowLabel: {
    color: Colors.textPrimary,
    fontSize: FontSize.body,
    fontWeight: '500',
  },
  rowLabelDanger: {
    color: Colors.statusMisplaced,
  },
  rowDetail: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    lineHeight: 18,
    marginTop: 2,
  },
  rowButton: {
    flexShrink: 0,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accent,
  },
  rowButtonText: {
    color: Colors.white,
    fontSize: FontSize.subhead,
    fontWeight: '600',
  },
  rowValue: {
    color: Colors.textTertiary,
    fontSize: FontSize.body,
    textAlign: 'right',
  },

  // ── Brand footer ──
  brand: {
    alignItems: 'center',
    gap: 2,
    paddingTop: Spacing.lg,
    paddingHorizontal: Spacing.lg,
  },
  brandName: {
    color: Colors.textPrimary,
    fontSize: FontSize.body,
    fontWeight: '700',
    marginTop: Spacing.sm,
  },
  brandText: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    textAlign: 'center',
  },

  // ── Rename sheet ──
  input: {
    backgroundColor: Colors.bgLayer,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    fontSize: FontSize.body, // smaller makes iPhones zoom in on focus
    color: Colors.textPrimary,
    borderWidth: 1,
    borderColor: Colors.borderGlassBright,
  },
  error: {
    color: Colors.statusMisplaced,
    fontSize: FontSize.subhead,
    marginTop: Spacing.sm,
  },
  saveBtn: {
    marginTop: Spacing.lg,
    backgroundColor: Colors.accent,
    paddingVertical: 14,
    borderRadius: Radii.xl,
    alignItems: 'center',
  },
  saveText: {
    color: Colors.white,
    fontSize: FontSize.body,
    fontWeight: '700',
  },
});
