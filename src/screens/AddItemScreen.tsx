import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  Platform,
  Image,
  ActivityIndicator,
} from 'react-native';
import Tap from '../components/Tap';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import {
  Category,
  Location,
  Status,
  ClothingItem,
  CATEGORY_LABELS,
  STATUS_LABELS,
  STATUS_COLORS,
  COLOR_SWATCHES,
} from '../types/wardrobe';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import { useWardrobe } from '../context/WardrobeContext';
import FadeSlideIn from '../components/FadeSlideIn';
import PressableScale from '../components/PressableScale';
import DiscardDialog from '../components/DiscardDialog';
import Sheet, { SheetCloseButton, SheetHeader, SheetScrollView } from '../components/Sheet';
import CutoutHost from '../components/CutoutHost';
import { CutoutStrength, removeImageBackground } from '../utils/backgroundRemoval';
import { persistPhoto } from '../utils/photoStorage';
import { toPiece } from '../utils/destinations';
import {
  CategoryIcon,
  LocationIcon,
  Camera,
  ImageIcon,
  RotateCcw,
  Sparkles,
} from '../components/AppIcons';

const CATEGORIES: Category[] = ['tops', 'bottoms', 'underwear', 'footwear', 'outerwear', 'accessories'];
const LOCATIONS: Location[] = ['batangas_dorm', 'calamba_home', 'in_transit_bag'];
const STATUSES: Status[] = ['clean', 'worn', 'in_laundry'];
const CUTOUT_STRENGTHS: { key: CutoutStrength; label: string }[] = [
  { key: 'light', label: 'Less' },
  { key: 'normal', label: 'Normal' },
  { key: 'strong', label: 'More' },
];

export default function AddItemScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const route = useRoute<any>();
  const editItem = route.params?.editItem as ClothingItem | undefined;

  const { addItem, addItems, updateItem, currentLocation, showToast, getLocationLabel } = useWardrobe();

  const [name, setName] = useState(editItem?.name ?? '');
  const [category, setCategory] = useState<Category>(editItem?.category ?? 'tops');
  const [color, setColor] = useState(editItem?.color ?? 'White');
  const [brand, setBrand] = useState(editItem?.brand ?? '');
  const [location, setLocation] = useState<Location>(editItem?.location ?? currentLocation);
  const [status, setStatus] = useState<Status>(editItem?.status ?? 'clean');
  const [isUniform, setIsUniform] = useState(editItem?.isUniformWhiteTee ?? false);
  const [notes, setNotes] = useState(editItem?.notes ?? '');
  const [quantity, setQuantity] = useState(1);

  // Image & non-AI background removal states
  const [originalUri, setOriginalUri] = useState<string | null>(editItem?.imageUrl ?? null);
  const [cutoutUri, setCutoutUri] = useState<string | null>(null);
  const [isCutoutActive, setIsCutoutActive] = useState(false);
  const [isLoadingPhoto, setIsLoadingPhoto] = useState(false);
  const [isProcessingBg, setIsProcessingBg] = useState(false);
  const [cutoutStrength, setCutoutStrength] = useState<CutoutStrength>('normal');
  const cutoutRun = useRef(0); // a new photo or close makes an unfinished load or cutout out of date
  const isPhotoBusy = isLoadingPhoto || isProcessingBg;

  useEffect(() => () => {
    cutoutRun.current++;
  }, []);

  // What the form held when it opened, to tell whether anything was entered since
  const form = {
    name, category, color, brand, location, status, isUniform, notes, quantity,
    photo: originalUri, isCutoutActive, isLoadingPhoto,
  };
  const opened = useRef(form);
  const hasEntries = () =>
    (Object.keys(form) as (keyof typeof form)[]).some((key) => form[key] !== opened.current[key]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const usePhoto = async (picked: string) => {
    const run = ++cutoutRun.current;
    setIsLoadingPhoto(true);
    setIsProcessingBg(false);
    try {
      // Shrinks it on web; copies it out of the picker's cache on phones
      const savedUri = await persistPhoto(picked);
      if (run !== cutoutRun.current) return;
      setOriginalUri(savedUri);
      setCutoutUri(null);
      setIsCutoutActive(false);
      setCutoutStrength('normal');
    } catch {
      if (run !== cutoutRun.current) return;
      showToast({ message: "This browser can't open that photo. Try a JPEG or PNG.", type: 'warning' });
    } finally {
      if (run === cutoutRun.current) setIsLoadingPhoto(false);
    }
  };

  // Gallery Picker
  const pickFromGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        await usePhoto(result.assets[0].uri);
      }
    } catch {
      showToast({ message: "Couldn't open your photo library. Try again.", type: 'warning' });
    }
  };

  // Camera Capture
  const takeWithCamera = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        showToast({ message: 'Camera is blocked. Allow camera access in your browser or phone settings, or pick a photo instead.', type: 'warning' });
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        await usePhoto(result.assets[0].uri);
      }
    } catch {
      showToast({ message: "Couldn't open the camera. Try again or pick a photo instead.", type: 'warning' });
    }
  };

  const handleRemoveBackground = async (strength = cutoutStrength) => {
    if (!originalUri || isProcessingBg || isLoadingPhoto) return;
    const run = ++cutoutRun.current;
    setIsProcessingBg(true);
    try {
      const result = await persistPhoto(await removeImageBackground(originalUri, strength));
      if (run !== cutoutRun.current) return;
      setCutoutUri(result);
      setIsCutoutActive(true);
      setCutoutStrength(strength);
    } catch {
      if (run !== cutoutRun.current) return;
      showToast({ message: "Couldn't find the garment in this photo. Try a plainer backdrop in a different color, or keep the original.", type: 'warning' });
    } finally {
      if (run === cutoutRun.current) setIsProcessingBg(false);
    }
  };

  const [open, setOpen] = useState(true);
  /** Returns false when the sheet stays open to ask about unsaved entries. */
  const handleClose = () => {
    if (hasEntries()) {
      setConfirmDiscard(true);
      return false;
    }
    setOpen(false);
    return true;
  };

  // The keyboard's Next key moves through these
  const colorField = useRef<React.ComponentRef<typeof TextInput>>(null);
  const brandField = useRef<React.ComponentRef<typeof TextInput>>(null);
  const notesField = useRef<React.ComponentRef<typeof TextInput>>(null);

  const handleSave = () => {
    if (!open || isPhotoBusy) return; // already saved or still preparing photo
    if (!name.trim()) {
      showToast({ message: 'Give your clothing item a name', type: 'warning' });
      return;
    }
    if (!color.trim()) {
      showToast({ message: 'Select or enter a color', type: 'warning' });
      return;
    }

    const finalImage = isCutoutActive && cutoutUri ? cutoutUri : originalUri;

    if (editItem) {
      updateItem(editItem.id, {
        wearCount:
          status === 'clean'
            ? 0
            : status === 'worn'
            ? editItem.status === 'worn'
              ? editItem.wearCount ?? 1
              : 1
            : editItem.wearCount ?? 0,
        name: name.trim(),
        category,
        color: color.trim(),
        brand: brand.trim() || null,
        location,
        status,
        // Changing to Worn in the full editor counts as wearing it now
        lastWornAt:
          status === 'worn' && editItem.status !== 'worn'
            ? new Date().toISOString()
            : editItem.lastWornAt,
        imageUrl: finalImage,
        isUniformWhiteTee: isUniform,
        notes: notes.trim(),
      });
      showToast({ message: `Updated ${name.trim()}`, type: 'success', to: toPiece(editItem.id) });
    } else if (quantity > 1) {
      const baseName = name.trim();
      const createdItems: ClothingItem[] = [];
      const baseId = Date.now().toString(36);
      const nowIso = new Date().toISOString();

      for (let i = 1; i <= quantity; i++) {
        let itemName = baseName;
        if (/#\d+$/.test(itemName)) {
          itemName = itemName.replace(/#\d+$/, `#${i}`);
        } else {
          itemName = `${baseName} #${i}`;
        }

        createdItems.push({
          id: `${baseId}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          name: itemName,
          category,
          color: color.trim(),
          brand: brand.trim() || null,
          location,
          status,
          imageUrl: finalImage,
          isUniformWhiteTee: isUniform,
          lastWornAt: null,
          wearCount: status === 'worn' ? 1 : 0,
          notes: notes.trim(),
          createdAt: nowIso,
        });
      }

      addItems(createdItems);
    } else {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      addItem({
        id,
        name: name.trim(),
        category,
        color: color.trim(),
        brand: brand.trim() || null,
        location,
        status,
        imageUrl: finalImage,
        isUniformWhiteTee: isUniform,
        lastWornAt: null,
        wearCount: status === 'worn' ? 1 : 0,
        notes: notes.trim(),
        createdAt: new Date().toISOString(),
      });
      showToast({ message: `Added ${name.trim()} to wardrobe`, type: 'success', to: toPiece(id) });
    }

    setOpen(false);
  };

  const activeImagePreview = isCutoutActive && cutoutUri ? cutoutUri : originalUri;

  return (
    <Sheet
      page
      visible={open}
      onClose={handleClose}
      onClosed={() => navigation.goBack()}
      label={editItem ? 'Edit Piece' : 'Add Item'}
      header={
        <SheetHeader
          title={editItem ? 'Edit Piece' : 'Add Item'}
          subtitle={editItem ? 'Update garment details' : 'Capture a new clothing item'}
        >
          <SheetCloseButton onPress={handleClose} />
        </SheetHeader>
      }
      dialogs={
        <DiscardDialog
          visible={confirmDiscard}
          title={editItem ? 'Discard your changes?' : 'Discard this item?'}
          message={
            editItem
              ? `Your changes to ${editItem.name} haven't been saved.`
              : "What you entered hasn't been saved."
          }
          keepLabel="Keep Editing"
          onKeep={() => setConfirmDiscard(false)}
          onDiscard={() => {
            setConfirmDiscard(false);
            setOpen(false);
          }}
        />
      }
    >
          <SheetScrollView
            contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Photo Picker & Non-AI Background Cutout Card */}
            <FadeSlideIn delay={40} fromY={12}>
              <View style={styles.photoCard}>
                <View style={styles.specular} />

                {activeImagePreview ? (
                  <View style={styles.previewContainer}>
                    <CutoutHost />
                    <View
                      style={[
                        styles.imageFrame,
                        isCutoutActive && styles.cutoutFrame,
                      ]}
                    >
                      <Image
                        source={{ uri: activeImagePreview }}
                        style={styles.previewImage}
                        resizeMode="contain"
                      />
                      {isLoadingPhoto && (
                        <View style={styles.photoBusyOverlay}>
                          <ActivityIndicator size="small" color={Colors.accent} />
                          <Text style={styles.photoBusyText}>Loading photo…</Text>
                        </View>
                      )}
                    </View>

                    {/* Cutout Actions */}
                    <View style={styles.cutoutActions}>
                      <View style={styles.cutoutBtnRow}>
                        <PressableScale
                          onPress={() => handleRemoveBackground()}
                          scaleTo={0.94}
                          style={[styles.removeBgBtn, isLoadingPhoto && styles.removeBgBtnDisabled]}
                          disabled={isPhotoBusy}
                          accessibilityState={{ disabled: isPhotoBusy, busy: isProcessingBg }}
                        >
                          {isProcessingBg ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              {cutoutUri ? (
                                <RotateCcw size={14} color="#FFFFFF" strokeWidth={2.2} />
                              ) : (
                                <Sparkles size={14} color="#FFFFFF" strokeWidth={2.2} />
                              )}
                              <Text style={styles.removeBgText}>
                                {cutoutUri ? 'Try Again' : 'Remove Background'}
                              </Text>
                            </View>
                          )}
                        </PressableScale>

                        <PressableScale
                          onPress={pickFromGallery}
                          scaleTo={0.94}
                        >
                          <View style={styles.changePhotoBtn}>
                            <Text style={styles.changePhotoText}>Change</Text>
                          </View>
                        </PressableScale>
                      </View>

                      {/* Toggle Cutout vs Original */}
                      {cutoutUri && (
                        <View style={styles.cutoutControls}>
                          <View style={styles.viewToggleRow}>
                            <Tap
                              onPress={() => setIsCutoutActive(false)}
                              disabled={isPhotoBusy}
                              accessibilityState={{ selected: !isCutoutActive, disabled: isPhotoBusy }}
                              style={[
                                styles.viewToggleBtn,
                                !isCutoutActive && styles.viewToggleBtnActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.viewToggleText,
                                  !isCutoutActive && styles.viewToggleTextActive,
                                ]}
                              >
                                Original
                              </Text>
                            </Tap>

                            <Tap
                              onPress={() => setIsCutoutActive(true)}
                              disabled={isPhotoBusy}
                              accessibilityState={{ selected: isCutoutActive, disabled: isPhotoBusy }}
                              style={[
                                styles.viewToggleBtn,
                                isCutoutActive && styles.viewToggleBtnActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.viewToggleText,
                                  isCutoutActive && styles.viewToggleTextActive,
                                ]}
                              >
                                Cut out
                              </Text>
                            </Tap>
                          </View>

                          {/* Sensitivity Pills */}
                          <View style={styles.toleranceRow}>
                            <Text style={styles.toleranceLabel}>Remove:</Text>
                            {CUTOUT_STRENGTHS.map(({ key, label }) => (
                              <Tap
                                key={key}
                                onPress={() => handleRemoveBackground(key)}
                                disabled={isPhotoBusy}
                                accessibilityLabel={`Remove ${label.toLowerCase()} background`}
                                accessibilityState={{ selected: cutoutStrength === key, disabled: isPhotoBusy }}
                                style={[
                                  styles.tolBtn,
                                  cutoutStrength === key && styles.tolBtnActive,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.tolText,
                                    cutoutStrength === key && styles.tolTextActive,
                                  ]}
                                >
                                  {label}
                                </Text>
                              </Tap>
                            ))}
                          </View>
                          <Text style={styles.cutoutHint}>Part of it missing? Try Less. Background left? Try More.</Text>
                        </View>
                      )}
                    </View>
                  </View>
                ) : (
                  <View style={styles.emptyPhotoContainer}>
                    <Text style={styles.photoLabel}>Add Garment Photo</Text>
                    <Text style={styles.photoSubLabel}>
                      After adding it, you can remove the background
                    </Text>

                    {isLoadingPhoto && (
                      <View style={styles.photoBusyRow}>
                        <ActivityIndicator size="small" color={Colors.accent} />
                        <Text style={styles.photoBusyText}>Loading photo…</Text>
                      </View>
                    )}

                    <View style={styles.photoChoiceRow}>
                      <PressableScale
                        scaleTo={0.95}
                        onPress={takeWithCamera}
                        style={styles.photoChoiceBtn}
                      >
                        <Camera size={20} color={Colors.textPrimary} />
                        <Text style={styles.photoChoiceText}>Take Photo</Text>
                      </PressableScale>

                      <PressableScale
                        scaleTo={0.95}
                        onPress={pickFromGallery}
                        style={styles.photoChoiceBtn}
                      >
                        <ImageIcon size={20} color={Colors.textPrimary} />
                        <Text style={styles.photoChoiceText}>Choose Gallery</Text>
                      </PressableScale>
                    </View>
                  </View>
                )}
              </View>
            </FadeSlideIn>

            {/* Name */}
            <FadeSlideIn delay={80} fromY={12}>
              <Text style={styles.fieldLabel}>Name *</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  accessibilityLabel="Item name"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => colorField.current?.focus()}
                  placeholder='e.g. "White Uniqlo Airism Tee"'
                  placeholderTextColor={Colors.textTertiary}
                />
              </View>

              {/* Color Swatch Picker + Custom Input */}
              <Text style={styles.fieldLabel}>Color *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.colorSwatchRow}
              >
                {COLOR_SWATCHES.map((swatch) => {
                  const isSelected = color.toLowerCase() === swatch.name.toLowerCase();
                  return (
                    <Tap
                      key={swatch.name}
                      onPress={() => setColor(swatch.name)}
                      accessibilityState={{ selected: isSelected }}
                      style={[
                        styles.colorSwatchBtn,
                        isSelected && styles.colorSwatchBtnActive,
                      ]}
                    >
                      <View
                        style={[
                          styles.colorSwatchCircle,
                          { backgroundColor: swatch.hex, borderColor: swatch.border },
                        ]}
                      />
                      <Text
                        style={[
                          styles.colorSwatchName,
                          isSelected && styles.colorSwatchNameActive,
                        ]}
                      >
                        {swatch.name}
                      </Text>
                    </Tap>
                  );
                })}
              </ScrollView>
              <View style={[styles.inputWrap, { marginTop: 8 }]}>
                <TextInput
                  style={styles.input}
                  value={color}
                  onChangeText={setColor}
                  ref={colorField}
                  accessibilityLabel="Color"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => brandField.current?.focus()}
                  placeholder="Or enter custom color name..."
                  placeholderTextColor={Colors.textTertiary}
                />
              </View>

              {/* Brand */}
              <Text style={styles.fieldLabel}>Brand (Optional)</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={styles.input}
                  value={brand}
                  onChangeText={setBrand}
                  ref={brandField}
                  accessibilityLabel="Brand"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => notesField.current?.focus()}
                  placeholder='e.g. "Uniqlo", "Zara", "Nike"'
                  placeholderTextColor={Colors.textTertiary}
                />
              </View>
            </FadeSlideIn>

            {/* Quantity Selector (Batch Multiples) */}
            {!editItem && (
              <FadeSlideIn delay={100} fromY={12}>
                <View style={styles.quantityHeader}>
                  <Text style={styles.fieldLabel}>Quantity</Text>
                  <Text style={styles.quantitySub}>
                    {quantity > 1 ? `Creates ${quantity} pieces numbered #1 to #${quantity}` : '1 piece'}
                  </Text>
                </View>
                <View style={styles.quantityChipRow}>
                  {[1, 2, 3, 4, 5, 6].map((q) => {
                    const active = quantity === q;
                    return (
                      <PressableScale
                        key={q}
                        scaleTo={0.93}
                        onPress={() => setQuantity(q)}
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`Add ${q}`}
                      >
                        <View style={[styles.qtyChip, active && styles.qtyChipActive]}>
                          <Text style={[styles.qtyChipText, active && styles.qtyChipTextActive]}>
                            ×{q}
                          </Text>
                        </View>
                      </PressableScale>
                    );
                  })}
                </View>
              </FadeSlideIn>
            )}

            {/* Category */}
            <FadeSlideIn delay={120} fromY={12}>
              <Text style={styles.fieldLabel}>Category</Text>
              <View style={styles.chipRow}>
                {CATEGORIES.map((cat) => {
                  const active = cat === category;
                  return (
                    <PressableScale
                      key={cat}
                      scaleTo={0.93}
                      onPress={() => setCategory(cat)}
                      accessibilityState={{ selected: active }}
                    >
                      <View style={[styles.chip, active && styles.chipActive]}>
                        <CategoryIcon
                          category={cat}
                          size={13}
                          color={active ? '#FFFFFF' : Colors.textTertiary}
                          strokeWidth={2}
                        />
                        <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                          {CATEGORY_LABELS[cat]}
                        </Text>
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            </FadeSlideIn>

            {/* Location */}
            <FadeSlideIn delay={150} fromY={12}>
              <Text style={styles.fieldLabel}>Location</Text>
              <View style={styles.chipRow}>
                {LOCATIONS.map((loc) => {
                  const active = loc === location;
                  const rawLabel = getLocationLabel(loc);
                  const displayLabel =
                    loc === 'in_transit_bag' && (rawLabel === 'In-Transit Bag' || rawLabel === 'in_transit_bag')
                      ? 'Transit Bag'
                      : rawLabel;
                  return (
                    <PressableScale
                      key={loc}
                      scaleTo={0.93}
                      onPress={() => setLocation(loc)}
                      accessibilityState={{ selected: active }}
                      style={styles.placeChip}
                    >
                      <View style={[styles.chip, active && styles.chipActive]}>
                        <LocationIcon
                          location={loc}
                          size={13}
                          color={active ? '#FFFFFF' : Colors.textTertiary}
                          strokeWidth={2}
                        />
                        <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                          {displayLabel}
                        </Text>
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            </FadeSlideIn>

            {/* Status */}
            <FadeSlideIn delay={180} fromY={12}>
              <Text style={styles.fieldLabel}>Status</Text>
              <View style={styles.chipRow}>
                {STATUSES.map((st) => {
                  const active = st === status;
                  return (
                    <PressableScale
                      key={st}
                      scaleTo={0.93}
                      onPress={() => setStatus(st)}
                      accessibilityState={{ selected: active }}
                    >
                      <View
                        style={[
                          styles.chip,
                          active && {
                            backgroundColor: STATUS_COLORS[st] + '22',
                            borderColor: STATUS_COLORS[st] + '66',
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.statusDot,
                            { backgroundColor: STATUS_COLORS[st] },
                          ]}
                        />
                        <Text
                          style={[
                            styles.chipText,
                            active && {
                              color: STATUS_COLORS[st],
                              fontWeight: '700',
                            },
                          ]}
                        >
                          {STATUS_LABELS[st]}
                        </Text>
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            </FadeSlideIn>

            {/* School uniform toggle */}
            <FadeSlideIn delay={210} fromY={12}>
              <PressableScale
                scaleTo={0.97}
                onPress={() => setIsUniform(!isUniform)}
                accessibilityRole="switch"
                accessibilityState={{ checked: isUniform }}
              >
                <View style={[styles.toggleRow, isUniform && styles.toggleRowActive]}>
                  <View style={styles.toggleLeft}>
                    <Text style={styles.toggleTitle}>School Uniform Staple</Text>
                    <Text style={styles.toggleSub}>
                      Tag for fast school uniform rotation in Fit Studio
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.toggleIndicator,
                      isUniform && styles.toggleIndicatorOn,
                    ]}
                  >
                    <View
                      style={[
                        styles.toggleThumb,
                        isUniform && styles.toggleThumbOn,
                      ]}
                    />
                  </View>
                </View>
              </PressableScale>
            </FadeSlideIn>

            {/* Notes */}
            <FadeSlideIn delay={240} fromY={12}>
              <Text style={styles.fieldLabel}>Notes</Text>
              <View style={[styles.inputWrap, styles.textAreaWrap]}>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={notes}
                  onChangeText={setNotes}
                  ref={notesField}
                  accessibilityLabel="Notes"
                  placeholder="e.g. Wash cold, loose fit, keeps me cool in Batangas heat"
                  placeholderTextColor={Colors.textTertiary}
                  multiline
                  numberOfLines={3}
                />
              </View>
            </FadeSlideIn>

            {/* Save Button */}
            <FadeSlideIn delay={270} fromY={14}>
              <PressableScale
                scaleTo={0.96}
                onPress={handleSave}
                disabled={isPhotoBusy}
                accessibilityState={{ disabled: isPhotoBusy, busy: isPhotoBusy }}
              >
                <View style={[styles.saveBtn, isPhotoBusy && styles.saveBtnDisabled]}>
                  {isPhotoBusy ? (
                    <View style={styles.saveBtnBusy}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                      <Text style={styles.saveBtnText}>
                        {isLoadingPhoto ? 'Loading photo…' : 'Removing background…'}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.saveBtnText}>
                      {editItem ? 'Save Changes' : 'Save to Wardrobe'}
                    </Text>
                  )}
                </View>
              </PressableScale>
            </FadeSlideIn>
          </SheetScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: 24,
    paddingTop: Spacing.xs,
  },
  photoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  specular: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  emptyPhotoContainer: {
    paddingVertical: Spacing.lg,
    alignItems: 'center',
    backgroundColor: Colors.bgSubtle,
    borderRadius: Radii.xl,
    borderWidth: 1.5,
    borderColor: Colors.borderGlass,
    borderStyle: 'dashed',
    gap: 6,
  },
  photoLabel: {
    color: Colors.textPrimary,
    fontSize: FontSize.body,
    fontWeight: '700',
  },
  photoSubLabel: {
    textAlign: 'center',
    color: Colors.textTertiary,
    fontSize: FontSize.footnote,
    marginBottom: 8,
  },
  photoChoiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 4,
  },
  photoChoiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
  },
  photoChoiceText: {
    color: Colors.textPrimary,
    fontSize: FontSize.subhead,
    fontWeight: '600',
  },
  previewContainer: {
    alignItems: 'center',
    gap: Spacing.md,
  },
  imageFrame: {
    width: 170,
    height: 170,
    borderRadius: Radii.lg,
    backgroundColor: Colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  cutoutFrame: {
    backgroundColor: Colors.bgDeep,
    borderColor: Colors.borderGlassBright,
  },
  previewImage: {
    width: 160,
    height: 160,
  },
  photoBusyOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoBusyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  photoBusyText: {
    color: Colors.textSecondary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  cutoutActions: {
    width: '100%',
    gap: 8,
  },
  cutoutBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  removeBgBtn: {
    flex: 1,
    backgroundColor: Colors.accent,
    borderRadius: Radii.pill,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBgBtnDisabled: {
    opacity: 0.6,
  },
  removeBgText: {
    color: '#FFFFFF',
    fontSize: FontSize.footnote,
    fontWeight: '700',
  },
  changePhotoBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changePhotoText: {
    color: Colors.textSecondary,
    fontSize: FontSize.footnote,
    fontWeight: '600',
  },
  cutoutControls: {
    backgroundColor: Colors.bgSubtle,
    borderRadius: Radii.lg,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  viewToggleRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(20, 20, 19, 0.05)',
    borderRadius: Radii.pill,
    padding: 2,
  },
  viewToggleBtn: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    alignItems: 'center',
  },
  viewToggleBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  viewToggleText: {
    color: Colors.textTertiary,
    fontSize: FontSize.caption,
    fontWeight: '600',
  },
  viewToggleTextActive: {
    color: Colors.textPrimary,
  },
  toleranceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  toleranceLabel: {
    color: Colors.textTertiary,
    fontSize: FontSize.caption,
    fontWeight: '600',
  },
  cutoutHint: {
    color: Colors.textTertiary,
    fontSize: FontSize.caption,
  },
  tolBtn: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  tolBtnActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  tolText: {
    color: Colors.textTertiary,
    fontSize: FontSize.caption,
    fontWeight: '600',
  },
  tolTextActive: {
    color: '#FFFFFF',
  },
  fieldLabel: {
    color: Colors.textTertiary,
    fontSize: FontSize.caption,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 14,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  quantityHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  quantitySub: {
    fontSize: FontSize.caption,
    color: Colors.textTertiary,
    fontStyle: 'italic',
  },
  quantityChipRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  qtyChip: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  qtyChipActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  qtyChipText: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    fontWeight: '600',
  },
  qtyChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  colorSwatchRow: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 4,
  },
  colorSwatchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  colorSwatchBtnActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.bgSubtle,
  },
  colorSwatchCircle: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  colorSwatchName: {
    fontSize: FontSize.footnote,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  colorSwatchNameActive: {
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  inputWrap: {
    borderRadius: Radii.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    backgroundColor: '#FFFFFF',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 3,
  },
  input: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 11,
    color: Colors.textPrimary,
    fontSize: FontSize.body, // smaller makes iPhones zoom in on focus
  },
  textAreaWrap: {
    minHeight: 80,
  },
  textArea: {
    textAlignVertical: 'top',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  placeChip: {
    maxWidth: '100%', // a long place name is cut short instead of leaving the screen
  },
  chipActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  chipText: {
    flexShrink: 1,
    color: Colors.textTertiary,
    fontSize: FontSize.footnote,
    fontWeight: '500',
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.lg,
    backgroundColor: '#FFFFFF',
    borderRadius: Radii.xl,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  toggleRowActive: {
    borderColor: 'rgba(29, 78, 216, 0.25)',
    backgroundColor: Colors.locBatangasBg,
  },
  toggleLeft: { flex: 1 },
  toggleTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.callout,
    fontWeight: '600',
    marginBottom: 2,
  },
  toggleSub: {
    color: Colors.textTertiary,
    fontSize: FontSize.caption,
    lineHeight: 15,
  },
  toggleIndicator: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.bgDeep,
    padding: 2,
    justifyContent: 'center',
  },
  toggleIndicatorOn: {
    backgroundColor: Colors.accent,
  },
  toggleThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  toggleThumbOn: {
    alignSelf: 'flex-end',
  },
  saveBtn: {
    backgroundColor: Colors.accent,
    paddingVertical: 15,
    borderRadius: Radii.xl,
    alignItems: 'center',
    marginTop: Spacing.lg,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
  },
  saveBtnDisabled: {
    opacity: 0.65,
  },
  saveBtnBusy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: FontSize.body,
    fontWeight: '700',
  },
});
