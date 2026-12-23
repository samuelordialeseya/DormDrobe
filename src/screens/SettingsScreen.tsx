import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  Platform,
  Share,
  TextInput,
  Modal,
} from 'react-native';
import Tap from '../components/Tap';
import app from '../../app.json';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWardrobe } from '../context/WardrobeContext';
import { useScrollToTopOnTab } from '../utils/tabs';
import { BackLevel, restartApp, useBackLayer } from '../utils/backLayers';
import { Colors, Radii, Spacing, Typography } from '../theme/theme';
import FadeSlideIn from '../components/FadeSlideIn';
import ScreenHeader from '../components/ScreenHeader';
import PressableScale from '../components/PressableScale';
import { AppStorage, isStoragePersisted, requestPersistentStorage } from '../utils/storage';
import {
  ShieldCheck,
  HardDrive,
  DownloadSimple,
  UploadSimple,
  BarChart3,
  Layers,
  Shirt,
  Check,
  LocationIcon,
} from '../components/AppIcons';

export default function SettingsScreen() {
  const {
    items,
    exportBackup,
    restoreBackup,
    showToast,
    locationNames,
    updateLocationNames,
    getLocationLabel,
    clearAllData,
    resetToSeedData,
  } = useWardrobe();
  const [isPersisted, setIsPersisted] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'clear' | 'erase' | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useScrollToTopOnTab(scrollRef);
  const homeField = useRef<React.ComponentRef<typeof TextInput>>(null);
  const bagField = useRef<React.ComponentRef<typeof TextInput>>(null);
  useBackLayer(!!confirmAction, BackLevel.dialog, () => {
    if (isActionLoading) return false;
    setConfirmAction(null);
  });

  const [dormName, setDormName] = useState(locationNames.batangas_dorm);
  const [homeName, setHomeName] = useState(locationNames.calamba_home);
  const [bagName, setBagName] = useState(locationNames.in_transit_bag);

  useEffect(() => {
    setDormName(locationNames.batangas_dorm);
    setHomeName(locationNames.calamba_home);
    setBagName(locationNames.in_transit_bag);
  }, [locationNames]);

  const handleSaveLocationNames = async () => {
    try {
      await updateLocationNames({
        batangas_dorm: dormName.trim() || 'Batangas Dorm',
        calamba_home: homeName.trim() || 'Calamba Home',
        in_transit_bag: bagName.trim() || 'Transit Bag',
      });
      showToast({ message: 'Custom location names saved!', type: 'success' });
    } catch {
      showToast({ message: 'Could not save location names.', type: 'warning' });
    }
  };

  useEffect(() => {
    (async () => {
      const persisted = await isStoragePersisted();
      setIsPersisted(persisted);
    })();
  }, []);

  const handleEnablePersistence = async () => {
    const granted = await requestPersistentStorage();
    setIsPersisted(granted);
    if (granted) {
      showToast({ message: 'Persistent storage granted. Keep a backup too.', type: 'success' });
    } else {
      showToast({ message: 'Storage is running in best-effort local mode', type: 'info' });
    }
  };

  const handleExportBackup = async () => {
    try {
      setIsExporting(true);
      const jsonStr = await exportBackup();
      const now = new Date();
      const dateStr = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
      const filename = `dormdrobe_backup_${dateStr}.json`;

      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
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
        showToast({ message: `Backup downloading: ${filename}`, type: 'success' });
      } else {
        await Share.share({
          message: jsonStr,
          title: filename,
        });
        showToast({ message: 'Wardrobe backup generated!', type: 'success' });
      }
    } catch (err: any) {
      showToast({ message: `Export failed: ${err?.message || 'could not export wardrobe backup.'}`, type: 'warning' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleRestoreBackup = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async (e: any) => {
        const file = e.target?.files?.[0];
        if (!file) return;
        setIsRestoring(true);
        try {
          if (file.size > 100 * 1024 * 1024 && !window.confirm('Large backup (over 100 MB). Continue only if you created this file and your device has enough memory.')) return;
          if (!window.confirm('Replace this wardrobe, outfits, history and places? Export a backup first to keep the current data.')) return;
          const text = await file.text();
          const res = await restoreBackup(text);
          if (res.success) {
            showToast({
              message: `Restored ${res.count} garments from ${file.name}` + (res.droppedPhotos
                ? `. ${res.droppedPhotos} photo${res.droppedPhotos > 1 ? 's were' : ' was'} stored outside the backup and left out.` : ''),
              type: res.droppedPhotos ? 'warning' : 'success',
              duration: res.droppedPhotos ? 9000 : undefined,
            });
          } else {
            showToast({ message: `Restore failed: ${res.error || 'invalid backup file.'}`, type: 'warning' });
          }
        } catch (err: any) {
          showToast({ message: `Couldn't read that file: ${err?.message || 'unknown error'}`, type: 'warning' });
        } finally {
          setIsRestoring(false);
        }
      };
      input.click();
    } else {
      Alert.alert(
        'Restore on Mobile',
        'To restore a backup file, please open DormDrobe in Safari or Chrome and use the Restore button.',
      );
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setIsActionLoading(true);
    try {
      if (confirmAction === 'erase') {
        await AppStorage.erase();
        restartApp();
      } else if (confirmAction === 'clear') {
        await clearAllData();
        showToast({ message: 'Wardrobe cleared to 0 items.', type: 'info' });
      } else if (confirmAction === 'reset') {
        await resetToSeedData();
        showToast({ message: 'Sample wardrobe loaded.', type: 'success' });
      }
    } catch (err: any) {
      showToast({ message: err?.message || 'Action failed', type: 'warning' });
    } finally {
      setIsActionLoading(false);
      setConfirmAction(null);
    }
  };

  const stats = [
    { label: 'Total Pieces', value: items.length, color: Colors.textPrimary },
    { label: 'Clean & Ready', value: items.filter((i) => i.status === 'clean').length, color: Colors.statusClean },
    { label: 'Needs Wash', value: items.filter((i) => i.status === 'worn' || i.status === 'in_laundry').length, color: Colors.statusWorn },
    { label: getLocationLabel('batangas_dorm'), value: items.filter((i) => i.location === 'batangas_dorm').length, color: Colors.accent },
    { label: getLocationLabel('calamba_home'), value: items.filter((i) => i.location === 'calamba_home').length, color: Colors.textSecondary },
    { label: getLocationLabel('in_transit_bag'), value: items.filter((i) => i.location === 'in_transit_bag').length, color: Colors.statusDrying },
  ];

  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.safe} edges={['top']}>
        {/* Anchored Header — Native iOS feel, never scrolls away */}
        <ScreenHeader
          title="Settings"
          subtitle="Your wardrobe, privacy and support"
        />

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        >
          {/* Stats */}
          <FadeSlideIn delay={180} fromY={16}>
            <View style={styles.card}>
              <View style={styles.specular} />
              <View style={styles.cardHeader}>
                <View style={styles.cardIconBox}>
                  <BarChart3 size={20} color={Colors.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={styles.cardTitle}>Wardrobe Inventory</Text>
                  <Text style={styles.cardSubtitle}>{items.length} items logged</Text>
                </View>
              </View>
              <View style={styles.statsGrid}>
                {stats.map((s) => (
                  <View key={s.label} style={styles.statCell}>
                    <Text style={[styles.statNum, { color: s.color }]}>{s.value}</Text>
                    <Text style={styles.statLabel}>{s.label}</Text>
                  </View>
                ))}
              </View>
            </View>
          </FadeSlideIn>

          {/* Custom Locations Configuration */}
          <FadeSlideIn delay={150} fromY={16}>
            <View style={styles.card}>
              <View style={styles.specular} />
              <View style={styles.cardHeader}>
                <View style={styles.cardIconBox}>
                  <LocationIcon location="batangas_dorm" size={20} color={Colors.textPrimary} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={styles.cardTitle}>Custom Location Names</Text>
                  <Text style={styles.cardSubtitle}>Personalize for your school, dorm, or city</Text>
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>DORM / CAMPUS RESIDENCE</Text>
                <View style={styles.inputRow}>
                  <LocationIcon location="batangas_dorm" size={16} color={Colors.locBatangas} />
                  <TextInput
                    style={styles.textInput}
                    accessibilityLabel="Dorm name"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => homeField.current?.focus()}
                    value={dormName}
                    onChangeText={setDormName}
                    placeholder="e.g. Batangas Dorm, Taft Condo, UP Dorm"
                    placeholderTextColor={Colors.textTertiary}
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>HOME / FAMILY RESIDENCE</Text>
                <View style={styles.inputRow}>
                  <LocationIcon location="calamba_home" size={16} color={Colors.locCalamba} />
                  <TextInput
                    style={styles.textInput}
                    ref={homeField}
                    accessibilityLabel="Home name"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => bagField.current?.focus()}
                    value={homeName}
                    onChangeText={setHomeName}
                    placeholder="e.g. Calamba Home, Family House, Cavite Home"
                    placeholderTextColor={Colors.textTertiary}
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>LUGGAGE / TRANSIT BAG</Text>
                <View style={styles.inputRow}>
                  <LocationIcon location="in_transit_bag" size={16} color={Colors.locInTransit} />
                  <TextInput
                    style={styles.textInput}
                    ref={bagField}
                    accessibilityLabel="Bag name"
                    returnKeyType="done"
                    value={bagName}
                    onChangeText={setBagName}
                    placeholder="e.g. In-Transit Bag, Weekend Duffel"
                    placeholderTextColor={Colors.textTertiary}
                  />
                </View>
              </View>

              <PressableScale onPress={handleSaveLocationNames} scaleTo={0.96} style={{ marginTop: Spacing.sm }}>
                <View style={styles.saveBtn}>
                  <Check size={16} color="#FFFFFF" strokeWidth={2.4} />
                  <Text style={styles.saveBtnText}>Save Location Names</Text>
                </View>
              </PressableScale>
            </View>
          </FadeSlideIn>

          {/* 100% On-Device Privacy Card (Tarsi Model) */}
          <FadeSlideIn delay={60} fromY={16}>
            <View style={[styles.card, styles.privacyCard]}>
              <View style={styles.specular} />
              <View style={styles.cardHeader}>
                <View style={[styles.cardIconBox, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}>
                  <ShieldCheck size={20} color={Colors.statusClean} strokeWidth={2} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={styles.cardTitle}>Privacy & Data</Text>
                  <View style={styles.statusRow}>
                    <View style={[styles.statusDot, { backgroundColor: Colors.statusClean }]} />
                    <Text style={[styles.statusText, { color: Colors.statusClean }]}>
                      Local storage
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={styles.privacyBody}>
                Your photos, clothing, place names and wear logs stay on this device. Clearing browser data can erase them. Export a backup before switching devices.
              </Text>

              {/* Technical indicators */}
              <View style={styles.techPillRow}>
                <View style={styles.techPill}>
                  <Check size={12} color={Colors.statusClean} />
                  <Text style={styles.techPillText}>{Platform.OS === 'web' ? 'Saved in this browser' : 'Saved on this phone'}</Text>
                </View>
                <PressableScale onPress={handleEnablePersistence}>
                  <View style={[styles.techPill, isPersisted && styles.techPillActive]}>
                    <Check size={12} color={isPersisted ? Colors.statusClean : Colors.textTertiary} />
                    <Text style={[styles.techPillText, isPersisted && { color: Colors.statusClean }]}>
                      {isPersisted ? 'Persistent Storage: Active' : 'Enable Persistence'}
                    </Text>
                  </View>
                </PressableScale>
              </View>
            </View>
          </FadeSlideIn>

          {/* Backup & Restore (Tarsi-Style Safety Net) */}
          <FadeSlideIn delay={120} fromY={16}>
            <View style={styles.card}>
              <View style={styles.specular} />
              <View style={styles.cardHeader}>
                <View style={styles.cardIconBox}>
                  <HardDrive size={20} color={Colors.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={styles.cardTitle}>Wardrobe Backup & Restore</Text>
                  <Text style={styles.cardSubtitle}>Keep a private copy</Text>
                </View>
              </View>

              <Text style={styles.backupHint}>
                Backups are unencrypted JSON files and can contain your photos. Store them privately. Restore replaces your current wardrobe (large files need more memory).
              </Text>

              <View style={styles.backupActionRow}>
                <PressableScale onPress={handleExportBackup} style={styles.actionBtnWrapper}>
                  <View style={styles.backupBtnPrimary}>
                    <DownloadSimple size={16} color="#FFFFFF" strokeWidth={2} />
                    <Text style={styles.backupBtnTextPrimary}>
                      {isExporting ? 'Exporting...' : 'Export Backup'}
                    </Text>
                  </View>
                </PressableScale>

                <PressableScale onPress={handleRestoreBackup} style={styles.actionBtnWrapper}>
                  <View style={styles.backupBtnSecondary}>
                    <UploadSimple size={16} color={Colors.textPrimary} strokeWidth={2} />
                    <Text style={styles.backupBtnTextSecondary}>
                      {isRestoring ? 'Restoring...' : 'Restore'}
                    </Text>
                  </View>
                </PressableScale>
              </View>
            </View>
          </FadeSlideIn>

          {Platform.OS === 'web' && <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Help &amp; Support</Text>
              <a className="settingsLink" href="/support">Installation guide &amp; FAQs ↗</a>
              <a className="settingsLink" href="/support#contact">Report a problem or contact Samuel ↗</a>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Legal &amp; About</Text>
              <a className="settingsLink" href="/privacy">Privacy Policy ↗</a>
              <a className="settingsLink" href="/terms">Terms of Service ↗</a>
              <a className="settingsLink" href="/licenses">Open-source licenses ↗</a>
              <a className="settingsLink" href="/about">About DormDrobe ↗</a>
              <button className="settingsLink" onClick={() => window.dispatchEvent(new Event('dormdrobe:update'))}>Check for Updates</button>
            </View>
          </>}
          <FadeSlideIn delay={240} fromY={16}>
            <View style={styles.card}>
              <View style={styles.specular} />
              <View style={styles.cardHeader}>
                <View style={styles.cardIconBox}>
                  <Layers size={20} color={Colors.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={styles.cardTitle}>Data Reset</Text>
                  <Text style={styles.cardSubtitle}>Back up before replacing or deleting data.</Text>
                </View>
              </View>

              <View style={{ gap: 10, marginTop: 4 }}>
                <PressableScale onPress={() => setConfirmAction('reset')} scaleTo={0.96}>
                  <View style={styles.primaryActionBtn}>
                    <Text style={styles.primaryActionBtnText}>Load Sample Wardrobe</Text>
                  </View>
                </PressableScale>

                <PressableScale onPress={() => setConfirmAction('clear')} scaleTo={0.96}>
                  <View style={styles.dangerBtn}>
                    <Text style={styles.dangerBtnText}>Clear Wardrobe</Text>
                  </View>
                </PressableScale>
              </View>

              {Platform.OS === 'web' && <button className="settingsLink erase" onClick={() => setConfirmAction('erase')}>Delete All Local Data</button>}
              <Text style={styles.hint}>
                Clear Wardrobe keeps location settings. Downloaded backups must be deleted separately.
              </Text>
            </View>
          </FadeSlideIn>

          {/* About */}
          <FadeSlideIn delay={300} fromY={16}>
            <View style={[styles.card, styles.aboutCard]}>
              <View style={styles.specular} />
              <PressableScale scaleTo={0.92}>
                <View style={styles.aboutLogo}>
                  <Shirt size={32} color="#FFFFFF" strokeWidth={1.8} />
                </View>
              </PressableScale>
              <Text style={styles.aboutAppName}>DormDrobe</Text>
              <Text style={styles.aboutTagline}>Your private multi-location wardrobe companion</Text>
              <Text style={styles.aboutDesc}>
                Made by Samuel Ordiales for life between home and dorm.
              </Text>
              <Text style={styles.version}>Version {app.expo.version}</Text>
            </View>
          </FadeSlideIn>
        </ScrollView>

        {/* Cross-Platform Confirmation Modal (Web + Native) */}
        <Modal
          visible={!!confirmAction}
          transparent
          animationType="fade"
          onRequestClose={() => setConfirmAction(null)}
          aria-label="Please confirm"
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>
                {confirmAction === 'erase' ? 'Delete All Local Data?' : confirmAction === 'clear'
                  ? 'Clear All Wardrobe Data?'
                  : 'Load Sample Wardrobe?'}
              </Text>
              <Text style={styles.modalSubtitle}>
                {confirmAction === 'erase' ? 'Export a backup first. This permanently removes your wardrobe, photos, history, location names, preferences and terms acknowledgment from this browser. Downloaded files remain.' : confirmAction === 'clear'
                  ? 'Remove clothes, photos, outfits and wear history? Your settings will stay.'
                  : 'Replace your wardrobe, outfits and history with the sample collection?'}
              </Text>

              <View style={styles.modalBtnRow}>
                <Tap
                  onPress={() => setConfirmAction(null)}
                  style={styles.modalCancelBtn}
                  disabled={isActionLoading}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </Tap>

                <Tap
                  onPress={executeConfirmedAction}
                  style={[
                    styles.modalConfirmBtn,
                    confirmAction !== 'reset'
                      ? styles.modalConfirmDanger
                      : styles.modalConfirmPrimary,
                  ]}
                  disabled={isActionLoading}
                >
                  <Text style={styles.modalConfirmText}>
                    {isActionLoading
                      ? 'Processing...'
                      : confirmAction === 'erase' ? 'Delete All' : confirmAction === 'clear'
                      ? 'Yes, Clear All'
                      : 'Yes, Load Samples'}
                  </Text>
                </Tap>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bgBase },
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    paddingBottom: 120,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(20,20,19,0.06)',
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  privacyCard: {
    borderColor: 'rgba(22, 163, 74, 0.16)',
    backgroundColor: '#FCFDFB',
  },
  specular: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  cardIconBox: {
    width: 36,
    height: 36,
    borderRadius: Radii.md,
    backgroundColor: Colors.bgSubtle,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeaderText: { flex: 1 },
  cardTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  cardSubtitle: {
    color: Colors.textTertiary,
    fontSize: 12,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  privacyBody: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
    marginBottom: Spacing.md,
  },
  techPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  techPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(20,20,19,0.04)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  techPillActive: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  techPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textTertiary,
  },
  backupHint: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: Spacing.md,
  },
  backupActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtnWrapper: {
    flex: 1,
  },
  backupBtnPrimary: {
    backgroundColor: Colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: Radii.lg,
  },
  backupBtnTextPrimary: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  backupBtnSecondary: {
    backgroundColor: Colors.bgSubtle,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: Radii.lg,
  },
  backupBtnTextSecondary: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  hint: {
    color: Colors.textTertiary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  statCell: {
    width: '30.5%',
    borderRadius: Radii.lg,
    padding: Spacing.md,
    alignItems: 'center',
    backgroundColor: Colors.bgSubtle,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  statNum: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -1,
  },
  statLabel: {
    color: Colors.textTertiary,
    fontSize: 10,
    fontWeight: '500',
    marginTop: 3,
    textAlign: 'center',
  },
  primaryActionBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.lg,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.accent,
    marginBottom: 2,
  },
  primaryActionBtnText: {
    color: Colors.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  dangerBtn: {
    backgroundColor: 'rgba(220,38,38,0.06)',
    borderRadius: Radii.lg,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(220,38,38,0.18)',
    marginBottom: 2,
  },
  dangerBtnText: {
    color: '#B02121',
    fontSize: 14,
    fontWeight: '600',
  },
  aboutCard: {
    alignItems: 'center',
    paddingVertical: Spacing.xxl,
  },
  aboutLogo: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: Colors.accent,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  aboutAppName: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  aboutTagline: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    marginBottom: Spacing.md,
  },
  aboutDesc: {
    color: Colors.textTertiary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: Spacing.lg,
    paddingHorizontal: Spacing.lg,
  },
  version: {
    color: Colors.textTertiary,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  inputGroup: {
    marginTop: Spacing.sm,
  },
  inputLabel: {
    color: Colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '700',
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.bgSubtle,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  textInput: {
    flex: 1,
    borderRadius: Radii.xs, // softens the focus ring
    minWidth: 0,
    height: 42,
    color: Colors.textPrimary,
    fontSize: 16, // smaller makes iPhones zoom in on focus
    fontWeight: '500',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent,
    borderRadius: Radii.lg,
    paddingVertical: 12,
    marginTop: Spacing.xs,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 20, 19, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xxl,
    padding: 22,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
    marginBottom: 20,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'flex-end',
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    backgroundColor: Colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  modalConfirmBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmPrimary: {
    backgroundColor: Colors.accent,
  },
  modalConfirmDanger: {
    backgroundColor: '#B02121',
  },
  modalConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
