import { readFileSync } from 'node:fs';
import { defineConfig } from 'wxt';
import { resolveDevServerEnvironment } from './src/app/config/dev-server';
import { apiHostPermissions } from './src/app/config/host-permissions';
import { releaseManifestVersion } from './src/app/config/release-version';
import { pmsPlaywrightAssets } from '../../tooling/build/pms-playwright-runtime.mjs';

// WXT forwards this object to unimport. Its core types omit the plugin option,
// but autoImport:false is required by unimport 6 to disable source transforms.
const explicitImports = { autoImport: false, eslintrc: { enabled: false } };

// Capture the selected inputs before WXT loads local dotenv files. In
// particular an intentionally empty Owner hotel must not inherit a dev hotel.
const managedInputs =
  process.env.STAYFLOW_PRODUCTION_ENV_LOADED === 'extension' || process.env.STAYFLOW_DEVELOPMENT_ENV_LOADED === 'extension'
    ? Object.fromEntries(
        ['WXT_API_BASE_URL', 'WXT_CONSOLE_URL', 'WXT_ACCOMMODATION_ID', 'WXT_ACCOMMODATION_NAME'].map((name) => [
          name,
          process.env[name] ?? '',
        ]),
      )
    : undefined;

const packageVersion = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
).version;

// Tamagui's web constants retain these optional native-only flags.
const webPlatformDefines = {
  'process.env.TEST_NATIVE_PLATFORM': '""',
  'process.env.TAMAGUI_DYNAMIC_COLOR_IOS': '""',
};

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  entrypointsDir: '../entrypoints',
  modules: ['@wxt-dev/module-react'],
  // Development runs on a headless server; load the extension in Chrome manually.
  webExt: { disabled: true },
  hooks: {
    'prepare:publicPaths': (_wxt, paths) => {
      paths.push('/pms-playwright-runtime.js');
    },
    'build:publicAssets': (_wxt, files) => {
      files.push(...pmsPlaywrightAssets());
    },
    // Only a real bundle (build, zip, dev server) needs the Console URL. `wxt prepare`, the postinstall that runs
    // whenever the workspace installs (also for the Android/iOS store builds), resolves the config as a build too.
    'build:before': () => {
      if (!(managedInputs?.WXT_CONSOLE_URL ?? process.env.WXT_CONSOLE_URL)?.trim()) {
        throw new Error('Set WXT_CONSOLE_URL before starting or building the app');
      }
    },
    'config:resolved': (wxt) => {
      if (wxt.config.command === 'build' && process.env.STAYFLOW_DEVELOPMENT_ENV_LOADED === 'extension') {
        wxt.config.outDir += '-dev-bundle';
      }
      if (wxt.config.command === 'serve' && wxt.config.dev.server) {
        Object.assign(wxt.config.dev.server, resolveDevServerEnvironment(process.env));
      }
    },
  },
  imports: explicitImports,
  vite: () => ({
    ...(managedInputs ? { envDir: false } : {}),
    define: {
      ...webPlatformDefines,
      ...Object.fromEntries(
        Object.entries(managedInputs ?? {}).map(([name, value]) => [`import.meta.env.${name}`, JSON.stringify(value)]),
      ),
    },
    optimizeDeps: { rolldownOptions: { transform: { define: webPlatformDefines } } },
  }),
  // WXT invokes the manifest callback after loading mode-specific environment files.
  manifest: () => ({
    ...releaseManifestVersion(packageVersion, process.env.STAYFLOW_EXTENSION_BUILD),
    name: 'StayFlow',
    icons: { 16: '/icon/16.png', 32: '/icon/32.png', 48: '/icon/48.png', 128: '/icon/128.png' },
    action: { default_title: 'StayFlow' },
    minimum_chrome_version: '120',
    permissions: [
      'notifications',
      'offscreen',
      'alarms',
      'sidePanel',
      'storage',
      'tabs',
      'scripting',
      'webNavigation',
      // Observes the PMS tab's requests (never blocks or changes them); Chrome shows no install warning for it.
      'webRequest',
      'debugger',
    ],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    host_permissions: apiHostPermissions(
      managedInputs?.WXT_API_BASE_URL ?? process.env.WXT_API_BASE_URL ?? 'https://example.invalid',
    ),
  }),
});
