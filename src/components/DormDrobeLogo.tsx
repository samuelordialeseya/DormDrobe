import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Rect, Path, Circle, G } from 'react-native-svg';
import { Colors, FontSize } from '../theme/theme';

interface DormDrobeLogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
  variant?: 'dark' | 'light' | 'mark';
}

/**
 * DormDrobe brand emblem — architectural split-door "D" monogram with commuter sage handle dot.
 * Matches assets/brand-dormdrobe.svg, assets/logo-icon-dark.svg, and assets/logo-icon-light.svg.
 */
export default function DormDrobeLogo({
  size = 32,
  showWordmark = false,
  subtitle,
  variant = 'dark',
}: DormDrobeLogoProps) {
  const isLightBadge = variant === 'light';
  const isMarkOnly = variant === 'mark';
  const doorFill = isLightBadge || isMarkOnly ? '#141413' : '#F6F5F0';

  const emblem = isMarkOnly ? (
    <Svg width={size * 0.797} height={size} viewBox="0 0 204 256" fill="none">
      <Rect x="0" y="0" width="96" height="256" fill={doorFill} />
      <Path
        d="M108 0H160C184.301 0 204 19.6995 204 44V212C204 236.301 184.301 256 160 256H108V0Z"
        fill={doorFill}
      />
      <Circle cx="131" cy="128" r="10" fill="#486A51" />
    </Svg>
  ) : (
    <Svg width={size} height={size} viewBox="0 0 72 72" fill="none">
      {isLightBadge ? (
        <Rect
          x="1"
          y="1"
          width="70"
          height="70"
          rx="17"
          fill="#F6F5F0"
          stroke="#141413"
          strokeWidth="2"
        />
      ) : (
        <Rect width="72" height="72" rx="18" fill="#141413" />
      )}
      <G transform="translate(18.92, 14.58) scale(0.16734)">
        <Rect x="0" y="0" width="96" height="256" fill={doorFill} />
        <Path
          d="M108 0H160C184.301 0 204 19.6995 204 44V212C204 236.301 184.301 256 160 256H108V0Z"
          fill={doorFill}
        />
        <Circle cx="131" cy="128" r="10" fill="#486A51" />
      </G>
    </Svg>
  );

  if (!showWordmark) return emblem;

  return (
    <View style={styles.row}>
      {emblem}
      <View style={styles.textWrap}>
        <Text style={styles.wordmark} numberOfLines={1}>
          DormDrobe
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  textWrap: {
    flexShrink: 1,
  },
  wordmark: {
    color: Colors.textPrimary,
    fontSize: FontSize.headline,
    fontWeight: '700',
    letterSpacing: -0.45,
    lineHeight: 22,
  },
  subtitle: {
    color: Colors.textTertiary,
    fontSize: FontSize.footnote,
    fontWeight: '500',
    letterSpacing: -0.1,
    marginTop: 1,
  },
});
