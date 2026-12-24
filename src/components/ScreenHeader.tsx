import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Platform, useWindowDimensions } from 'react-native';
import { Colors, FontSize, Radii, Spacing } from '../theme/theme';
import { Location } from '../types/wardrobe';
import { LocationIcon } from './AppIcons';

const TILE = 44;

interface ScreenHeaderProps {
  title: string;
  /** Defaults to textPrimary. Home passes the current place's brand color. */
  titleColor?: string;
  subtitle?: string;
  /** Right-aligned slot on the title row (action buttons, date). */
  trailing?: React.ReactNode;
  /** Horizontal inset. Defaults to 24; Home passes Spacing.lg to line up with its cards. */
  inset?: number;
  /** Shows a hairline under the header once content has scrolled beneath it. */
  scrolled?: boolean;
  /** Fades just the title block, so it can cross-dissolve in step with the content below. */
  textOpacity?: Animated.Value;
  /** Current place. Shows its icon tile. */
  place?: Location;
  /** Rows below the title (e.g. the location switch). */
  children?: React.ReactNode;
}

/**
 * Shared page header: place tile, title, one quiet subtitle line, optional
 * trailing slot and a row below. One anatomy for every tab.
 */
export default function ScreenHeader({
  title,
  titleColor,
  subtitle,
  trailing,
  inset = 24,
  scrolled = false,
  textOpacity,
  place,
  children,
}: ScreenHeaderProps) {
  const narrow = useWindowDimensions().width < 360;
  const isHome = place === 'calamba_home';
  // 0 = dorm, 1 = home. Drives the tile's cross-fade.
  const progress = useRef(new Animated.Value(isHome ? 1 : 0)).current;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    Animated.timing(progress, {
      toValue: isHome ? 1 : 0,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [isHome, progress]);

  const tileColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [Colors.locBatangas, Colors.locCalamba],
  });

  const showTile = !!place && place !== 'in_transit_bag';

  return (
    <View
      style={[
        styles.wrap,
        { paddingHorizontal: inset },
        { borderBottomColor: scrolled ? Colors.borderGlass : 'transparent' },
      ]}
    >
      <View style={styles.row}>
        {showTile ? (
          <Animated.View style={[styles.tile, { backgroundColor: tileColor }]}>
            <LocationIcon location={place} size={22} color="#FFFFFF" weight="regular" />
          </Animated.View>
        ) : null}
        <Animated.View
          style={[styles.titleWrap, textOpacity ? { opacity: textOpacity } : null]}
        >
          <Text
            accessibilityRole="header"
            style={[styles.title, narrow && styles.titleNarrow, titleColor ? { color: titleColor } : null]}
            numberOfLines={2}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </Animated.View>
        {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      </View>
      {children ? <View style={styles.below}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingTop: 16,
    paddingBottom: Spacing.md,
    backgroundColor: Colors.bgBase,
    borderBottomWidth: 1,
    zIndex: 10,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap', // on narrow phones the controls drop below the title
    rowGap: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: Radii.md - 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: Platform.OS === 'android' ? 3 : 0,
  },
  titleWrap: {
    flex: 1,
    minWidth: 130,
    paddingRight: Spacing.sm,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: FontSize.largeTitle,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  titleNarrow: {
    fontSize: FontSize.title,
  },
  subtitle: {
    color: Colors.textTertiary,
    fontSize: FontSize.subhead,
    marginTop: 2,
    letterSpacing: -0.1,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  below: {
    marginTop: Spacing.md,
  },
});
