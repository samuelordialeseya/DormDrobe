import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions,
  Platform,
} from 'react-native';
import Tap from './Tap';
import { Smartphone, Monitor } from './AppIcons';
import { Colors } from '../theme/theme';

interface Props {
  children: React.ReactNode;
}

export default function DeviceFrame({ children }: Props) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isDesktop = windowWidth > 500;

  // View mode on PC: 'iphone' (390x844) or 'fullscreen'
  const [viewMode, setViewMode] = useState<'iphone' | 'fullscreen'>('iphone');
  const frameRef = useRef<any>(null);
  useContainModalsInFrame(frameRef, isDesktop && viewMode === 'iphone', windowWidth, windowHeight);

  // If on actual mobile phone or small viewport, render native 100% full screen
  if (!isDesktop) {
    return <View style={styles.nativeContainer}>{children}</View>;
  }

  const isIPhoneMode = viewMode === 'iphone';

  // iPhone 13 Dimensions
  const IPHONE_WIDTH = 390;
  const IPHONE_HEIGHT = 844;
  // Fit nicely inside browser height with clearance for top switcher
  const frameHeight = Math.min(IPHONE_HEIGHT, Math.max(480, windowHeight - 72));

  return (
    <View style={styles.desktopCanvas}>
      {/* Top Viewport Mode Switcher */}
      <View style={styles.desktopHeader}>
        <View style={styles.viewSwitcher}>
          <Tap
            onPress={() => setViewMode('iphone')}
            accessibilityState={{ selected: isIPhoneMode }}
            style={[styles.switchBtn, isIPhoneMode && styles.switchBtnActive]}
            activeOpacity={0.75}
          >
            <Smartphone
              size={13}
              color={isIPhoneMode ? '#FFFFFF' : 'rgba(255,255,255,0.45)'}
              strokeWidth={2}
            />
            <Text style={[styles.switchText, isIPhoneMode && styles.switchTextActive]}>
              iPhone 13 (390 × 844)
            </Text>
          </Tap>

          <Tap
            onPress={() => setViewMode('fullscreen')}
            accessibilityState={{ selected: !isIPhoneMode }}
            style={[styles.switchBtn, !isIPhoneMode && styles.switchBtnActive]}
            activeOpacity={0.75}
          >
            <Monitor
              size={13}
              color={!isIPhoneMode ? '#FFFFFF' : 'rgba(255,255,255,0.45)'}
              strokeWidth={2}
            />
            <Text style={[styles.switchText, !isIPhoneMode && styles.switchTextActive]}>
              Full PC View
            </Text>
          </Tap>
        </View>
      </View>

      {/* Main Container */}
      <View
        ref={frameRef}
        style={[
          styles.frameWrapper,
          isIPhoneMode
            ? {
                width: IPHONE_WIDTH,
                height: frameHeight,
                borderRadius: 48,
                borderWidth: 4,
                borderColor: '#25252A',
                overflow: 'hidden',
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 24 },
                shadowOpacity: 0.85,
                shadowRadius: 40,
                elevation: 25,
              }
            : styles.fullscreenFrame,
        ]}
      >
        {/* iPhone 13 Notch & iOS Status Bar (active only in iPhone mode) */}
        {isIPhoneMode && (
          <View pointerEvents="none" style={styles.topChrome}>
            {/* Notch */}
            <View style={styles.notch}>
              <View style={styles.speaker} />
              <View style={styles.camera} />
            </View>

            {/* iOS Status Bar */}
            <View style={styles.statusBar}>
              <Text style={styles.statusTime}>9:41</Text>
              <View style={styles.statusIcons}>
                {/* Cellular signal bars */}
                <View style={styles.signalBars}>
                  <View style={[styles.signalBar, { height: 4 }]} />
                  <View style={[styles.signalBar, { height: 6 }]} />
                  <View style={[styles.signalBar, { height: 8 }]} />
                  <View style={[styles.signalBar, { height: 10 }]} />
                </View>
                {/* 5G label */}
                <Text style={styles.networkText}>5G</Text>
                {/* Battery icon */}
                <View style={styles.batteryOuter}>
                  <View style={styles.batteryFill} />
                  <View style={styles.batteryCap} />
                </View>
              </View>
            </View>
          </View>
        )}

        {/* Application Content */}
        <View style={[styles.appContent, isIPhoneMode && styles.appContentIPhone]}>
          {children}
        </View>

        {/* iPhone Home Indicator Bar */}
        {isIPhoneMode && (
          <View pointerEvents="none" style={styles.homeIndicatorWrapper}>
            <View style={styles.homeIndicator} />
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * On web, React Native's <Modal> renders into a full-viewport fixed layer
 * attached to <body>, so sheets and dialogs spill across the whole desktop
 * instead of staying inside the simulated iPhone. While the iPhone frame is
 * shown, pin every modal layer to the frame's on-screen rectangle.
 */
function useContainModalsInFrame(
  frameRef: React.RefObject<any>,
  active: boolean,
  windowWidth: number,
  windowHeight: number,
) {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const STYLE_ID = 'dormdrobe-modal-in-frame';
    const remove = () => document.getElementById(STYLE_ID)?.remove();
    if (!active) {
      remove();
      return;
    }

    const apply = () => {
      const node = frameRef.current as unknown as HTMLElement | null;
      if (!node?.getBoundingClientRect) return;
      const r = node.getBoundingClientRect();
      let el = document.getElementById(STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = STYLE_ID;
        document.head.appendChild(el);
      }
      // 4px frame border; 44px inner radius matches the 48px outer corner.
      el.textContent = `
        [role="dialog"][aria-modal="true"] {
          left: ${r.left + 4}px !important;
          top: ${r.top + 4}px !important;
          width: ${r.width - 8}px !important;
          height: ${r.height - 8}px !important;
          right: auto !important;
          bottom: auto !important;
          border-radius: 44px !important;
          overflow: hidden !important;
        }
      `;
    };

    apply();
    // Layout settles a frame after mount / resize
    const raf = requestAnimationFrame(apply);
    return () => {
      cancelAnimationFrame(raf);
      remove();
    };
  }, [frameRef, active, windowWidth, windowHeight]);
}

const styles = StyleSheet.create({
  nativeContainer: {
    flex: 1,
    height: '100%' as any,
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
  desktopCanvas: {
    flex: 1,
    height: '100vh' as any,
    maxHeight: '100vh' as any,
    overflow: 'hidden',
    backgroundColor: Colors.bgDeep,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    ...Platform.select({
      web: {
        position: 'fixed' as any,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        overscrollBehavior: 'none',
      },
      default: {},
    }),
  },
  desktopHeader: {
    marginBottom: 10,
    alignItems: 'center',
  },
  viewSwitcher: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderRadius: 24,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(20,20,19,0.08)',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  switchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
  },
  switchBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  switchText: {
    color: Colors.textTertiary,
    fontSize: 12,
    fontWeight: '600',
  },
  switchTextActive: {
    color: Colors.textPrimary,
  },
  frameWrapper: {
    position: 'relative',
    backgroundColor: Colors.bgBase,
  },
  fullscreenFrame: {
    width: '100%',
    maxWidth: 900,
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    overflow: 'hidden',
  },
  topChrome: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 44,
    zIndex: 9999,
  },
  notch: {
    position: 'absolute',
    top: 0,
    left: '50%',
    marginLeft: -77,
    width: 154,
    height: 28,
    backgroundColor: '#000000',
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10000,
  },
  speaker: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#1C1C20',
  },
  camera: {
    position: 'absolute',
    right: 32,
    top: 9,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#0B0B14',
    borderWidth: 1,
    borderColor: '#191924',
  },
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
    paddingTop: 10,
  },
  statusTime: {
    color: '#1C1C1E',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  statusIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  signalBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    height: 10,
  },
  signalBar: {
    width: 2.5,
    backgroundColor: '#1C1C1E',
    borderRadius: 0.8,
  },
  networkText: {
    color: '#1C1C1E',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginRight: 2,
  },
  batteryOuter: {
    width: 22,
    height: 11,
    borderRadius: 3.5,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.6)',
    padding: 1.5,
    position: 'relative',
    justifyContent: 'center',
  },
  batteryFill: {
    height: '100%',
    width: '75%',
    backgroundColor: '#1C1C1E',
    borderRadius: 1.5,
  },
  batteryCap: {
    position: 'absolute',
    right: -3,
    width: 2,
    height: 4,
    borderRadius: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  appContent: {
    flex: 1,
  },
  appContentIPhone: {
    paddingTop: 44,
  },
  homeIndicatorWrapper: {
    position: 'absolute',
    bottom: 6,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 9999,
  },
  homeIndicator: {
    width: 134,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
});
