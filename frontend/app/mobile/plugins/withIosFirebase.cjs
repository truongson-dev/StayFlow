const { withPodfile, withInfoPlist, withEntitlementsPlist } = require('expo/config-plugins');

// FirebaseCoreInternal is Swift; give its GoogleUtilities dependency a module
// map without changing the linking mode of every existing React Native pod.
module.exports = function withIosFirebase(config) {
  config = withInfoPlist(config, (mod) => {
    mod.modResults.UIBackgroundModes = [
      ...new Set([...(mod.modResults.UIBackgroundModes ?? []), 'audio', 'push-to-talk']),
    ];
    return mod;
  });
  config = withEntitlementsPlist(config, (mod) => {
    mod.modResults['com.apple.developer.push-to-talk'] = true;
    return mod;
  });
  return withPodfile(config, (mod) => {
    const declaration = "  pod 'GoogleUtilities', :modular_headers => true";
    if (!mod.modResults.contents.includes(declaration)) {
      const anchor = '  use_expo_modules!';
      if (!mod.modResults.contents.includes(anchor)) throw new Error('Cannot locate Expo modules in iOS Podfile');
      mod.modResults.contents = mod.modResults.contents.replace(anchor, `${anchor}\n${declaration}`);
    }
    return mod;
  });
};
