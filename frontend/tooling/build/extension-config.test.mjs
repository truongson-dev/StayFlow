import { afterEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import config from '../../app/extension/wxt.config.ts';

afterEach(() => vi.unstubAllEnvs());

test('`wxt prepare`, the workspace postinstall, resolves the extension config without a Console URL', () => {
  // prepare resolves the config as a build; the Android/iOS store builds install the workspace with no extension inputs.
  vi.stubEnv('WXT_CONSOLE_URL', '');
  assert.doesNotThrow(() => config.hooks['config:resolved']({ config: { command: 'build', outDir: 'out' } }));
});

test('an extension bundle still requires the Console URL', () => {
  vi.stubEnv('WXT_CONSOLE_URL', ' ');
  assert.throws(() => config.hooks['build:before'](), /Set WXT_CONSOLE_URL/);
  vi.stubEnv('WXT_CONSOLE_URL', 'https://room.diid.vn/console');
  assert.doesNotThrow(() => config.hooks['build:before']());
});
