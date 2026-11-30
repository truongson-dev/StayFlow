const { withMainApplication, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = function withVpnNetworkMonitor(config) {
  config = withMainApplication(config, (mod) => {
    if (mod.modResults.language !== 'kt') {
      throw new Error('VpnNetworkMonitor requires a Kotlin MainApplication');
    }
    const marker = '    VpnNetworkMonitor.install()';
    if (!mod.modResults.contents.includes(marker)) {
      const anchor = '    super.onCreate()';
      if (!mod.modResults.contents.includes(anchor)) {
        throw new Error('Cannot locate MainApplication.onCreate for VpnNetworkMonitor');
      }
      mod.modResults.contents = mod.modResults.contents.replace(anchor, `${anchor}\n${marker}`);
    }
    return mod;
  });
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const packageName = mod.android.package;
      const directory = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java', ...packageName.split('.'));
      const source = await fs.readFile(path.join(__dirname, 'VpnNetworkMonitor.kt'), 'utf8');
      await fs.mkdir(directory, { recursive: true });
      await fs.writeFile(
        path.join(directory, 'VpnNetworkMonitor.kt'),
        source.replace(/^package .+$/m, `package ${packageName}`),
      );
      return mod;
    },
  ]);
};
