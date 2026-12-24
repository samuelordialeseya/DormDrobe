import React, { useEffect } from 'react';
import { View, StyleSheet, Platform, ActivityIndicator, Text } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WardrobeProvider, useWardrobe } from './src/context/WardrobeContext';
import RootNavigator from './src/navigation/RootNavigator';
import AppShell from './src/components/AppShell';
import { Colors, FontSize } from './src/theme/theme';
import { requestPersistentStorage } from './src/utils/storage';

// Override nav theme background to match our Apple Frost light design
const AppTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: Colors.bgBase,
    card: '#FFFFFF',
    text: Colors.textPrimary,
    border: 'transparent',
  },
};

/**
 * Holds the whole app on a loading screen until saved wardrobe data has been read.
 * Without this, an action taken during load (e.g. adding an item) could write a
 * near-empty list over the real wardrobe in storage.
 */
function LoadingGate({ children }: { children: React.ReactNode }) {
  const { loading, loadFailed } = useWardrobe();

  // Fade out the HTML launch screen (public/index.html) once the closet is ready,
  // so web launch looks like a native splash → app hand-off instead of blank → spinner.
  useEffect(() => {
    if (loading || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const splash = document.getElementById('boot-splash');
    if (!splash) return;
    splash.classList.add('is-leaving');
    const t = setTimeout(() => splash.remove(), 320);
    return () => clearTimeout(t);
  }, [loading]);

  // On web, public/site.js shows this message with a Retry button.
  if (loadFailed) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingText}>Your closet couldn't be opened. Nothing was changed. Close and reopen the app.</Text>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel="Loading your closet">
        <ActivityIndicator size="large" color={Colors.textSecondary} />
        <Text style={styles.loadingText}>Loading your closet…</Text>
      </View>
    );
  }
  return <>{children}</>;
}

export default function App() {
  useEffect(() => {
    // Automatically ask Safari (iOS) and Chromium (Android) to mark storage as persistent
    requestPersistentStorage();

    // Lock document scroll so whole-page browser dragging/rubberbanding is blocked,
    // and completely eliminate browser scrollbar tracks for a native iOS/Android feel.
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      let styleEl = document.getElementById('dormdrobe-viewport-lock');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'dormdrobe-viewport-lock';
        document.head.appendChild(styleEl);
      }
      styleEl.innerHTML = `
        html, body, #root {
          height: 100% !important;
          max-height: 100% !important;
          overflow: hidden !important;
          overscroll-behavior: none !important;
          -webkit-tap-highlight-color: transparent !important;
        }

        /* Suppress all browser scrollbars across Chrome, Safari, Firefox, and Edge */
        * {
          scrollbar-width: none !important;
          -ms-overflow-style: none !important;
        }
        *::-webkit-scrollbar {
          display: none !important;
          width: 0px !important;
          height: 0px !important;
          background: transparent !important;
        }

        /* Prevent text cursor / blue selection highlight when dragging on web */
        body {
          user-select: none;
          -webkit-user-select: none;
        }
        input, textarea {
          user-select: text;
          -webkit-user-select: text;
        }
      `;
    }
  }, []);

  return (
    <SafeAreaProvider>
      <AppShell>
        <WardrobeProvider>
          <View style={styles.root}>
            <StatusBar style="dark" />
            <LoadingGate>
              <NavigationContainer theme={AppTheme}>
                <RootNavigator />
              </NavigationContainer>
            </LoadingGate>
          </View>
        </WardrobeProvider>
      </AppShell>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bgBase,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    paddingHorizontal: 32,
    textAlign: 'center',
    fontSize: FontSize.callout,
    color: Colors.textSecondary,
  },
});
