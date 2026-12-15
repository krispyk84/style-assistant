import { ThemeProvider } from '@react-navigation/native';
import { router, Stack, useNavigationContainerRef } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ToastProvider } from '@/components/ui/toast-provider';
import { AuthProvider } from '@/contexts/auth-context';
import { ImmersiveViewerProvider } from '@/contexts/immersive-viewer-context';
import { WardrobeProvider } from '@/hooks/use-wardrobes';
import { AppThemeProvider, useTheme } from '@/contexts/theme-context';
import { buildNavTheme } from '@/constants/themes';
import { fontFamilies } from '@/constants/theme';
import { AppSessionProvider } from '@/contexts/app-session-provider';
import { useAppSession } from '@/hooks/use-app-session';
import { ScreenTracker } from '@/lib/analytics';
import { installShareHandoffListener, useShareHandoffRouter } from '@/lib/share-handoff';
import { useVestureMigrations } from '@/lib/db/useVestureMigrations';

// Subscribe to incoming share-handoff URLs once per JS instance. The listener
// also handles the cold-start URL via Linking.getInitialURL.
installShareHandoffListener();

// Without this, expo-splash-screen auto-hides the native launch screen the
// instant the RN root has its first paint, using its own built-in transition
// — which visibly cross-dissolves against our JS BrandSplash underneath even
// though the two are styled to match exactly, producing a brief dim-then-
// brighten flicker. Taking explicit control (prevent + zero-duration,
// no-fade hide once our own matching React UI has painted) makes the handoff
// an instant swap between two identical-looking screens instead of an
// animated cross-fade between them.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 0, fade: false });
const nativeSplashWatchdog = setTimeout(() => {
  SplashScreen.hideAsync().catch(() => {});
}, 8000);

// [BOOT-DIAG] Module evaluated — if you see this, the JS bundle loaded and
// this file was required successfully. Missing = bundle failed to parse.
console.log('[BOOT] _layout module loaded');

function AppNavigation() {
  const { appInstanceKey } = useAppSession();
  const { theme } = useTheme();
  const navTheme = buildNavTheme(theme);
  const navigationRef = useNavigationContainerRef();

  // Waits for the navigator to be ready, then pushes /closet-fit-check whenever
  // a new pending share lands. Mounting it here (inside the navigator's tree)
  // avoids the cold-start race the previous module-level push had.
  useShareHandoffRouter();

  // [BOOT-DIAG] Log when this component first renders and when nav becomes ready.
  useEffect(() => {
    console.log('[BOOT] AppNavigation mounted');
    const interval = setInterval(() => {
      if (navigationRef.isReady()) {
        console.log('[BOOT] NavigationContainer isReady — splash should hide now');
        clearInterval(interval);
      }
    }, 100);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!appInstanceKey) {
      return;
    }

    router.replace('/');
  }, [appInstanceKey]);

  return (
    <ThemeProvider value={navTheme}>
      <ScreenTracker />
      <Stack
        screenOptions={{
          // Native platform push/pop (slide-from-right on iOS) -- the
          // correct default for "going deeper into the hierarchy" (DESIGN.md's
          // Motion & Interaction section). This also restores the native
          // interactive swipe-back gesture's natural feel: it's tuned against
          // this exact transition, and visibly fights a 'fade' animation
          // instead of dragging it. 'fade'/'none' stay as deliberate per-
          // screen overrides below (the splash/auth handoff, which shows the
          // same-looking content either side of the transition) -- this
          // default only reaches genuine "push into a new screen" routes.
          animation: 'default',
          contentStyle: { backgroundColor: navTheme.colors.background },
          headerBackButtonDisplayMode: 'minimal',
          headerTitleAlign: 'center',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: navTheme.colors.background },
          headerTintColor: navTheme.colors.text,
          headerTitleStyle: {
            fontFamily: fontFamilies.semibold,
            fontSize: 16,
          },
        }}>
        {/* No animation — this route only ever shows a BrandSplash that looks
            identical to whatever screen it hands off to (native launch
            screen, or (app)'s own splash), so any enter/exit transition here
            is a visible fade between two near-identical frames rather than a
            real content change. That fade (not the native splash-hide) was
            the actual cause of the remaining post-launch flicker. */}
        <Stack.Screen name="index" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Screen name="auth" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="closet-fit-check" options={{ headerShown: false }} />
        <Stack.Screen name="care-dashboard" options={{ headerShown: false }} />
        <Stack.Screen name="care-pickup-prepare" options={{ headerShown: false }} />
        <Stack.Screen name="care-batch-detail" options={{ headerShown: false }} />
        <Stack.Screen name="selfie-review" options={{ headerShown: false }} />
        <Stack.Screen name="outfit-chat" options={{ headerShown: false }} />
        <Stack.Screen name="outfit-chat-details" options={{ headerShown: false }} />
        <Stack.Screen name="trip-day-variants" options={{ headerShown: false }} />
        <Stack.Screen name="results/[requestId]" options={{ headerShown: false }} />
        <Stack.Screen name="compare" options={{ headerShown: false }} />
        <Stack.Screen name="tier/[tier]" options={{ headerShown: false }} />
        <Stack.Screen name="create-look" options={{ headerShown: false }} />
        <Stack.Screen name="stylist-outfit" options={{ headerShown: false }} />
        <Stack.Screen name="trip-mode" options={{ headerShown: false }} />
        <Stack.Screen name="trip-results" options={{ headerShown: false }} />
        <Stack.Screen name="trip-anchors" options={{ headerShown: false }} />
        <Stack.Screen name="packing-list" options={{ headerShown: false }} />
        <Stack.Screen name="camera-capture" options={{ headerShown: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="generate-outfits" options={{ headerShown: false }} />
        {/* CP03B visual-review aid — no tab entry, reachable only at
            `/icon-specimen`. Remove with the screen once the visual pass is
            accepted. */}
        <Stack.Screen name="icon-specimen" options={{ headerShown: false }} />
        {/* Same reasoning as "index" — the handoff from index's BrandSplash
            into this group's own BrandSplash (shown while !isHydrated) is
            visually identical content, so it should never fade. */}
        <Stack.Screen name="(app)" options={{ headerShown: false, animation: 'none' }} />
      </Stack>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}

function NativeSplashController() {
  useEffect(() => {
    // Expo Router may restore or deep-link directly into a route other than
    // app/index.tsx. Release the native splash from the root so every startup
    // path reaches this handoff after React commits its first frame.
    const frame = requestAnimationFrame(() => {
      clearTimeout(nativeSplashWatchdog);
      SplashScreen.hideAsync().catch(() => {});
    });

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(nativeSplashWatchdog);
    };
  }, []);

  return null;
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  // [BOOT-DIAG] If the root layout throws before NavigationContainer mounts,
  // onReady never fires and the splash stays up. Log the error here so it
  // appears in the device console even if the UI is obscured by the splash.
  console.error('[BOOT] RootLayout ErrorBoundary caught:', error?.message, error?.stack);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <ScrollView
        contentContainerStyle={{ padding: 24, paddingTop: 48 }}
        onTouchEnd={retry}>
        <Text style={{ color: '#e00', fontSize: 15, fontWeight: '600', marginBottom: 12 }}>
          Something went wrong
        </Text>
        <Text style={{ color: '#333', fontSize: 13, fontWeight: '600', marginBottom: 4 }}>
          {error?.name ?? 'Error'}
        </Text>
        <Text style={{ color: '#666', fontSize: 12, marginBottom: 16 }}>
          {error?.message ?? 'An unexpected error occurred.'}
        </Text>
        <Text style={{ color: '#999', fontSize: 11, fontFamily: 'Courier', lineHeight: 16 }}>
          {error?.stack ?? ''}
        </Text>
        <Text style={{ color: '#aaa', fontSize: 12, marginTop: 24, textAlign: 'center' }}>
          Tap anywhere to retry
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function RootLayout() {
  // [BOOT-DIAG] First render — providers are about to mount.
  console.log('[BOOT] RootLayout rendering');

  // Local-first migration: applies lib/db/migrations/*.sql to the on-device
  // SQLite database on first launch (and any time a new migration ships).
  // Gated here, before anything else mounts, because every screen now
  // reads/writes through lib/db — a screen querying before the schema
  // exists would just fail. A failure here throws, which the ErrorBoundary
  // above already catches and displays; there's no sensible way to run
  // this app with a local database that failed to initialize, so this is
  // not treated as a soft/ignorable failure the way e.g. Firebase's
  // dev-variant init failure is.
  const migrations = useVestureMigrations();
  if (migrations.error) {
    throw migrations.error;
  }
  if (!migrations.success) {
    return null; // keeps the native splash screen up (see NativeSplashController) until ready
  }

  return (
    <AppThemeProvider>
      <AuthProvider>
        <AppSessionProvider>
          <ToastProvider>
            <ImmersiveViewerProvider>
              <WardrobeProvider>
                <NativeSplashController />
                <AppNavigation />
              </WardrobeProvider>
            </ImmersiveViewerProvider>
          </ToastProvider>
        </AppSessionProvider>
      </AuthProvider>
    </AppThemeProvider>
  );
}
