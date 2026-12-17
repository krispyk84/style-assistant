// Expo config plugin that migrates AppDelegate.swift off the legacy
// frame-based `UIWindow` + didFinishLaunchingWithOptions startup and onto a
// real UIWindowSceneDelegate, matching the UISceneDelegateClassName declared
// in app.config.ts's ios.infoPlist.UIApplicationSceneManifest.
//
// Why this exists: once iOS 27 forced a non-empty UIApplicationSceneManifest
// (required or the app crashes instantly with "UIScene life cycle is
// required"), iOS creates a real UIWindowScene for the app at launch — but
// the generated AppDelegate.swift still created its own bare
// `UIWindow(frame: UIScreen.main.bounds)` and started React on it directly in
// didFinishLaunchingWithOptions, never attaching that window to the scene.
// The result was a silent, crash-free black screen: JS executed fine
// (migrations, auth, routing all resolved correctly and logged as much), but
// nothing was ever actually presented on screen, because the window React
// rendered into was never connected to any scene.
//
// This plugin:
//   1. Makes AppDelegate's `reactNativeFactory`/`reactNativeDelegate` static
//      so the new SceneDelegate (a separate class, appended to the same
//      file) can reach them — there's one React instance for the app's one
//      scene.
//   2. Removes the window-creation + `factory.startReactNative(...)` call
//      from didFinishLaunchingWithOptions (Firebase's generated
//      `FirebaseApp.configure()` marker block is left untouched either side
//      of it — this plugin never edits inside that block).
//   3. Appends a `SceneDelegate` class that creates the window FROM the
//      connecting `UIWindowScene` in `scene(_:willConnectTo:options:)` and
//      starts React there instead — plus forwards incoming URLs and user
//      activities to `RCTLinkingManager`, since once a scene delegate exists
//      those arrive on the scene, not on the old
//      application(_:open:)/application(_:continue:) App Delegate callbacks.
//
// Runs at every `expo prebuild` since `ios/` is gitignored and regenerated
// from scratch each time (same precedent as with-modular-headers.js).

const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const WINDOW_CREATION_LINE = '    window = UIWindow(frame: UIScreen.main.bounds)\n';

const START_REACT_NATIVE_BLOCK =
  '    factory.startReactNative(\n' +
  '      withModuleName: "main",\n' +
  '      in: window,\n' +
  '      launchOptions: launchOptions)\n';

const SCENE_DELEGATE_CLASS = `
// Added by plugins/with-scene-delegate.js — see that file for why. Starts
// React on the window belonging to THIS scene, rather than the bare
// UIScreen-bounds window the generated template created, which nothing ever
// attached to a scene.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
    guard let windowScene = scene as? UIWindowScene else { return }
    guard let factory = AppDelegate.reactNativeFactory else { return }

    let sceneWindow = UIWindow(windowScene: windowScene)
    self.window = sceneWindow

    factory.startReactNative(
      withModuleName: "main",
      in: sceneWindow,
      launchOptions: nil)

    if let urlContext = connectionOptions.urlContexts.first {
      RCTLinkingManager.application(UIApplication.shared, open: urlContext.url, options: [:])
    }
    if let userActivity = connectionOptions.userActivities.first {
      RCTLinkingManager.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    guard let url = URLContexts.first?.url else { return }
    RCTLinkingManager.application(UIApplication.shared, open: url, options: [:])
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    RCTLinkingManager.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }
}
`;

module.exports = function withSceneDelegate(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const projectName = cfg.modRequest.projectName;
      const appDelegatePath = path.join(
        cfg.modRequest.platformProjectRoot,
        projectName,
        'AppDelegate.swift'
      );

      let contents = fs.readFileSync(appDelegatePath, 'utf8');

      if (contents.includes('class SceneDelegate')) {
        // Idempotency guard — shouldn't normally trigger since
        // `expo prebuild --clean` regenerates ios/ from scratch every time,
        // but keeps a non-clean prebuild harmless rather than corrupting the
        // file with a duplicate class.
        return cfg;
      }

      if (!contents.includes(WINDOW_CREATION_LINE) || !contents.includes(START_REACT_NATIVE_BLOCK)) {
        throw new Error(
          '[with-scene-delegate] Could not locate the expected window-creation or ' +
            "factory.startReactNative(...) text in the generated AppDelegate.swift. " +
            "The Expo template likely changed — update this plugin's anchors."
        );
      }

      contents = contents
        .replace(WINDOW_CREATION_LINE, '')
        .replace(START_REACT_NATIVE_BLOCK, '')
        .replace(
          'var reactNativeDelegate: ExpoReactNativeFactoryDelegate?',
          'static var reactNativeDelegate: ExpoReactNativeFactoryDelegate?'
        )
        .replace(
          'var reactNativeFactory: RCTReactNativeFactory?',
          'static var reactNativeFactory: RCTReactNativeFactory?'
        )
        .replace('reactNativeDelegate = delegate', 'AppDelegate.reactNativeDelegate = delegate')
        .replace('reactNativeFactory = factory', 'AppDelegate.reactNativeFactory = factory');

      contents = contents.trimEnd() + '\n' + SCENE_DELEGATE_CLASS;

      fs.writeFileSync(appDelegatePath, contents);
      return cfg;
    },
  ]);
};
