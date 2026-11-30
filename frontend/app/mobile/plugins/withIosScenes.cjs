const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Xcode 27 requires UIScene. Keep the pinned Expo SDK and its factory/subscribers.
// Debug links expo-dev-launcher 6 (SDK 54), whose AppDelegate subscriber needs React Native started into a window
// before super.application(didFinishLaunching) returns, as in Expo's own AppDelegate; the scene then adopts that
// window. From SDK 55 the launcher no longer needs it, so this Debug branch goes with the SDK upgrade.
const LAUNCH = `sceneLaunchOptions = launchOptions
    #if DEBUG
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
    #endif`;
module.exports = function withIosScenes(config) {
  config = withInfoPlist(config, (mod) => {
    const manifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'StayFlow',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).StayFlowSceneDelegate',
          },
        ],
      },
    };
    const existing = mod.modResults.UIApplicationSceneManifest;
    if (existing && JSON.stringify(existing) !== JSON.stringify(manifest))
      throw new Error('Review the existing iOS scene manifest before replacing it');
    mod.modResults.UIApplicationSceneManifest = manifest;
    return mod;
  });
  return withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') throw new Error('iOS scenes require the Expo Swift AppDelegate');
    if (mod.modResults.contents.includes('class StayFlowSceneDelegate')) return mod;
    const window = '  var window: UIWindow?';
    const startup =
      /#if os\(iOS\) \|\| os\(tvOS\)\s+window = UIWindow\(frame: UIScreen.main.bounds\)\s+factory.startReactNative\(\s+withModuleName: "main",\s+in: window,\s+launchOptions: launchOptions\)\s+#endif/;
    if (!mod.modResults.contents.includes(window) || !startup.test(mod.modResults.contents))
      throw new Error('Review the changed Expo AppDelegate before applying iOS scene support');
    mod.modResults.contents = mod.modResults.contents
      .replace(window, `${window}\n  var sceneLaunchOptions: [UIApplication.LaunchOptionsKey: Any]?`)
      .replace(startup, LAUNCH);
    mod.modResults.contents += `\n${readFileSync(join(__dirname, 'StayFlowSceneDelegate.swift'), 'utf8')}`;
    return mod;
  });
};
