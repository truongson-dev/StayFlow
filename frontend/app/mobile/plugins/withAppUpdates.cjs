const { withMainApplication, withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');
module.exports = function withAppUpdates(config) {
  config = withAppBuildGradle(config, (mod) => {
    const dependency = 'implementation("com.google.android.play:app-update:2.1.0")';
    if (!mod.modResults.contents.includes(dependency)) mod.modResults.contents += `\ndependencies { ${dependency} }\n`;
    return mod;
  });
  config = withMainApplication(config, (mod) => {
    if (mod.modResults.language !== 'kt') throw new Error('AppUpdates requires Kotlin MainApplication');
    const marker = 'add(AppUpdatesPackage())';
    if (!mod.modResults.contents.includes(marker)) {
      const anchor = 'PackageList(this).packages.apply {';
      if (!mod.modResults.contents.includes(anchor)) throw new Error('Cannot locate AppUpdates registration');
      mod.modResults.contents = mod.modResults.contents.replace(anchor, `${anchor}\n              ${marker}`);
    }
    return mod;
  });
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const directory = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...mod.android.package.split('.'),
      );
      await fs.mkdir(directory, { recursive: true });
      const source = await fs.readFile(path.join(__dirname, 'AppUpdates.kt'), 'utf8');
      await fs.writeFile(
        path.join(directory, 'AppUpdates.kt'),
        source.replace(/^package .+$/m, `package ${mod.android.package}`),
      );
      return mod;
    },
  ]);
};
