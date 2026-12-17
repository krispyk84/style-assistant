import { execSync } from 'node:child_process';

import type { ExpoConfig } from 'expo/config';

// Build provenance (Project Swiss, Phase 02): the frontend Git revision and
// build date are captured at prebuild time and surfaced in Settings → Build
// Information, so the exact build on a physical iPhone can be identified.
// Both resolve to 'unknown' rather than throwing when git is unavailable
// (e.g. a CI tarball checkout) — provenance degrading is acceptable;
// breaking prebuild over a missing label is not.
function resolveBuildGitRevision(): string {
  try {
    const revision = execSync('git rev-parse HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim();
    return /^[0-9a-f]{40}$/.test(revision) ? revision : 'unknown';
  } catch {
    return 'unknown';
  }
}

// Side-by-side build variants. Set APP_VARIANT=development to produce a
// Vesture Dev build that installs alongside the App Store / production
// build with its own bundle identifier and display name.
//
// Firebase + Apple Sign-In plugins stay active in both variants — their
// pods are pulled in by React Native autolinking either way, and the
// Firebase plugin is what injects `use_modular_headers!` into the
// Podfile so those pods compile. In the dev build Firebase fails to
// initialize at runtime (the `.dev` bundle id doesn't match the prod
// `GoogleService-Info.plist`); that's an accepted soft failure — no
// analytics in dev — until you register the `.dev` bundle id in your
// Firebase project and drop a `GoogleService-Info.dev.plist`.
const IS_DEV = process.env.APP_VARIANT === 'development';

const config: ExpoConfig = {
  name: IS_DEV ? 'Vesture Dev' : 'Vesture',
  slug: 'style-assistant',
  version: '0.0.6',
  platforms: ['ios'],
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: IS_DEV ? 'styleassistantdev' : 'styleassistant',
  userInterfaceStyle: 'light',
  newArchEnabled: true,
  ios: {
    bundleIdentifier: IS_DEV
      ? 'com.krispyk84.styleassistant.dev'
      : 'com.krispyk84.styleassistant',
    supportsTablet: false,
    // Always reference the prod plist so the Firebase plugin can copy a
    // file into ios/Vesture/. In the dev variant the bundle id won't match
    // the plist's CLIENT_ID, so Firebase init logs a warning at startup
    // and analytics/crashlytics no-op — fine for a refactor test build.
    googleServicesFile: './GoogleService-Info.plist',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // iOS 27 SDKs hard-require a scene manifest at launch (a bare
      // UIApplicationDelegate-only app without one crashes immediately with
      // "UIScene life cycle is required"). A named configuration with no
      // UISceneDelegateClassName was tried first and produced a worse,
      // silent failure: iOS creates a real UIWindowScene for the app, but
      // AppDelegate.swift's own `window = UIWindow(frame:...)` +
      // `factory.startReactNative(...)` in didFinishLaunchingWithOptions
      // never attaches that window to the scene — React renders into a
      // window nobody ever presents, producing a persistent black screen
      // with no crash and a perfectly live JS thread. Fixed by naming a
      // real UISceneDelegateClassName (see plugins/with-scene-delegate.js,
      // which both adds the matching Swift SceneDelegate class and moves
      // the window-creation/React-start call into its
      // `scene(_:willConnectTo:options:)`).
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: false,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication: [
            {
              UISceneConfigurationName: 'Default Configuration',
              UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
            },
          ],
        },
      },
    },
    buildNumber: '14',
  },
  plugins: [
    './plugins/with-modular-headers',
    './plugins/with-development-team',
    './plugins/with-scene-delegate',
    './plugins/with-closet-share-extension',
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    [
      'expo-font',
      {
        fonts: [
          './assets/fonts/switzer/Switzer-Light.otf',
          './assets/fonts/switzer/Switzer-Regular.otf',
          './assets/fonts/switzer/Switzer-Italic.otf',
          './assets/fonts/switzer/Switzer-Medium.otf',
          './assets/fonts/switzer/Switzer-Semibold.otf',
          './assets/fonts/switzer/Switzer-Bold.otf',
        ],
      },
    ],
    '@react-native-firebase/app',
    '@react-native-firebase/crashlytics',
    'expo-apple-authentication',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Vesture uses your location to show current weather and tailor seasonal outfit suggestions.',
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'Vesture uses your photo library so you can upload anchor items, candidate pieces, and outfit selfies.',
        cameraPermission:
          'Vesture uses the camera so you can capture anchor items, candidate pieces, and outfit selfies.',
      },
    ],
    [
      'expo-audio',
      {
        microphonePermission:
          'Vesture uses your microphone so you can speak your stylist brief instead of typing it.',
      },
    ],
    [
      'expo-calendar',
      {
        calendarPermission:
          'Vesture uses your calendar to schedule outfit events.',
        remindersPermission:
          'Vesture needs access to Reminders to export your packing list.',
      },
    ],
    [
      'expo-media-library',
      {
        photosPermission:
          'Vesture saves your generated haircut guide to your photo library.',
        savePhotosPermission:
          'Vesture saves your generated haircut guide to your photo library.',
        isAccessMediaLocationEnabled: false,
      },
    ],
    [
      'expo-splash-screen',
      {
        // Generated wordmark asset (domain/ai-prompts doesn't apply here --
        // see the repo-root generation script this was produced with:
        // Helvetica Neue Medium "vesture.", rendered at 3x for retina
        // crispness) -- the native OS-level launch screen can't render the
        // Wordmark component directly (it draws before any JS loads), so
        // this is the one place the wordmark still needs a static image.
        image: './assets/images/splash-wordmark.png',
        // imageWidth chosen so the rendered text width matches BrandSplash's
        // live Wordmark at SPLASH_WORDMARK_SIZE (32) as closely as possible
        // (944x372 source, text occupies ~74.6% of that canvas width,
        // "vesture." at fontSize 32 measures ~117pt wide -> 117 / 0.746) --
        // any mismatch between the native launch splash and the JS
        // BrandSplash it hands off to shows up as a visible pop/flicker at
        // that handoff instant.
        imageWidth: 157,
        resizeMode: 'contain',
        backgroundColor: '#FFFFFF',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    // Confirmed root cause of the root-layout "Cannot read property
    // 'ErrorBoundary' of undefined" launch crash: with this enabled,
    // Metro's Release/Hermes bundle resolves the root app/_layout.tsx route
    // module to undefined inside expo-router's contextModule() lookup.
    // Disabling it eliminated the crash in a direct A/B test (same commit,
    // same Node version, same device). Do not re-enable without first
    // re-confirming this is fixed upstream.
    reactCompiler: false,
  },
  extra: {
    router: {},
    eas: {
      projectId: '40fa7bfb-a09f-4a9f-983e-7e1a7f32976b',
    },
    // Surfaces the variant flag to JS via expo-constants if needed for
    // labelling, debug overlays, or analytics tagging in future work.
    appVariant: IS_DEV ? 'development' : 'production',
    // Build provenance — see resolveBuildGitRevision above. Evaluated at
    // prebuild time (both deploy scripts run `expo prebuild --clean`),
    // so these describe the exact checkout the binary was built from.
    buildGitRevision: resolveBuildGitRevision(),
    buildDate: new Date().toISOString(),
  },
};

export default config;
