const { AndroidConfig, withAndroidManifest, withMainApplication, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = function withVoiceListening(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest['uses-permission'] ??= [];
    for (const permission of [
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
    ]) {
      if (!manifest['uses-permission'].some((entry) => entry.$['android:name'] === permission)) {
        manifest['uses-permission'].push({ $: { 'android:name': permission } });
      }
    }
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.service ??= [];
    if (!application.service.some((entry) => entry.$['android:name'] === '.VoiceListeningService')) {
      application.service.push({
        $: {
          'android:name': '.VoiceListeningService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'mediaPlayback',
        },
      });
    }
    return mod;
  });
  config = withMainApplication(config, (mod) => {
    if (mod.modResults.language !== 'kt') throw new Error('VoiceListening requires Kotlin MainApplication');
    const marker = '              add(VoiceListeningPackage())';
    if (!mod.modResults.contents.includes(marker)) {
      const anchor = 'PackageList(this).packages.apply {';
      if (!mod.modResults.contents.includes(anchor)) throw new Error('Cannot locate React packages for VoiceListening');
      mod.modResults.contents = mod.modResults.contents.replace(anchor, `${anchor}\n${marker}`);
    }
    return mod;
  });
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const packageName = mod.android.package;
      const directory = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java', ...packageName.split('.'));
      await fs.mkdir(directory, { recursive: true });
      for (const fileName of ['VoiceListening.kt', 'VoiceHeartbeat.kt', 'VoiceHeartbeatRetry.kt']) {
        const source = await fs.readFile(path.join(__dirname, fileName), 'utf8');
        await fs.writeFile(path.join(directory, fileName), source.replace(/^package .+$/m, `package ${packageName}`));
      }
      return mod;
    },
  ]);
};
