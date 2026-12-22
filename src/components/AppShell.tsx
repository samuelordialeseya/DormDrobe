import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/theme';

/** Phones and tablets, whichever way they are held. A computer has a mouse. */
const isTouchDevice =
  Platform.OS !== 'web' ||
  (typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);

/** Widest the app gets on a computer. Sheets there match it. */
const COLUMN = 480;
export const SHEET_MAX_WIDTH = isTouchDevice ? 640 : COLUMN;

/** Holds the app: the full screen on phones and tablets, a centered column on computers. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.canvas, !isTouchDevice && styles.desk, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={[styles.app, !isTouchDevice && styles.column]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: Colors.bgBase,
    ...Platform.select({
      web: {
        height: '100dvh' as any,
        maxHeight: '100dvh' as any,
        overflow: 'hidden',
        overscrollBehavior: 'none',
      },
      default: {},
    }),
  },
  app: {
    flex: 1,
    width: '100%',
    maxWidth: 900,
  },
  desk: {
    backgroundColor: Colors.bgDeep,
  },
  column: {
    maxWidth: COLUMN,
    backgroundColor: Colors.bgBase,
  },
});
