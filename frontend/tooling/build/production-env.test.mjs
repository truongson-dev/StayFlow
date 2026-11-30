import { test, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const wrapper = fileURLToPath(new URL('./with-production-env.cjs', import.meta.url));
const cleanupDirectories = [];
afterEach(() => {
  for (const directory of cleanupDirectories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function fixture(content) {
  const directory = mkdtempSync(join(tmpdir(), 'diroom-production-env-test-'));
  cleanupDirectories.push(directory);
  const invoked = join(directory, 'ssh-called');
  const input = join(directory, 'remote.env');
  writeFileSync(input, content);
  writeFileSync(
    join(directory, 'ssh'),
    `#!/usr/bin/env node
const fs=require('node:fs');
fs.writeFileSync(process.env.TEST_SSH_INVOKED,JSON.stringify(process.argv.slice(2)));
if(process.env.TEST_SSH_FAIL){console.error('private remote diagnostic');process.exit(1);}
process.stdout.write(fs.readFileSync(process.env.TEST_REMOTE_ENV));
`,
    { mode: 0o700 },
  );
  const env = {
    ...process.env,
    PATH: `${directory}:${process.env.PATH}`,
    DIROOM_BUILD_ENV: 'remote',
    DIROOM_PRODUCTION_ENV_HOST: 'srv-test',
    DIROOM_PRODUCTION_ENV_DIR: '/etc/diroom',
    TEST_REMOTE_ENV: input,
    TEST_SSH_INVOKED: invoked,
  };
  delete env.DIROOM_PRODUCTION_ENV_LOADED;
  return {
    invoked,
    run: (app, code, extra = {}) =>
      spawnSync(process.execPath, [wrapper, app, process.execPath, '-e', code], {
        env: { ...env, ...extra },
        encoding: 'utf8',
      }),
  };
}

test('remote production wins over inherited dev settings and keeps an empty hotel', () => {
  const f = fixture(
    'WXT_API_BASE_URL=https://prod.invalid\nWXT_CONSOLE_URL=https://console.test:24443/console\nWXT_ACCOMMODATION_ID=\nNODE_OPTIONS=--bad-option\n',
  );
  const result = f.run(
    'extension',
    `
    const assert=require('node:assert/strict');
    assert.equal(process.env.WXT_API_BASE_URL,'https://prod.invalid');
    assert.equal(process.env.WXT_CONSOLE_URL,'https://console.test:24443/console');
    assert.equal(process.env.WXT_ACCOMMODATION_ID,'');
    assert.equal(process.env.NODE_ENV,'production');
  `,
    {
      WXT_API_BASE_URL: 'https://dev.invalid',
      WXT_CONSOLE_URL: 'https://stale.test',
      WXT_ACCOMMODATION_ID: 'dev-hotel',
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync(f.invoked));
});

test('SSH errors stop before the build and do not print remote diagnostics', () => {
  const f = fixture('WXT_API_BASE_URL=https://prod.invalid');
  const result = f.run('extension', 'console.log("BUILD_STARTED")', { TEST_SSH_FAIL: '1' });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout + result.stderr, /BUILD_STARTED|private remote diagnostic/);
});

test('missing remote settings do not fall back to local process values', () => {
  const f = fixture('NEXT_PUBLIC_BASE_PATH=/guest');
  const result = f.run('pwa', 'process.exit(0)', { PWA_API_BASE_URL: 'https://dev.invalid' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing PWA_API_BASE_URL/);
});

test('provided CI build never contacts SSH and preserves exit status', () => {
  const f = fixture('');
  const result = f.run('pwa', 'process.exit(7)', {
    DIROOM_BUILD_ENV: 'provided',
    PWA_API_BASE_URL: 'http://fixture.invalid',
  });
  assert.equal(result.status, 7);
  assert.equal(existsSync(f.invoked), false);
});

test('mobile requires the complete inline credential bundle and disables dotenv fallback', () => {
  const f = fixture(
    'EXPO_PUBLIC_API_BASE_URL=https://prod.invalid\nEXPO_PUBLIC_CONSOLE_URL=https://console.test:24443/console\n',
  );
  assert.equal(f.run('mobile', 'process.exit(0)').status, 1);
  const full = fixture(
    [
      'EXPO_PUBLIC_API_BASE_URL=https://prod.invalid',
      'EXPO_PUBLIC_CONSOLE_URL=https://console.test:24443/console',
      'DIROOM_RELEASE_KEYSTORE_BASE64=Zml4dHVyZQ==',
      'DIROOM_RELEASE_PROPERTIES_BASE64=Zml4dHVyZQ==',
      'GOOGLE_SERVICES_JSON_BASE64=e30=',
    ].join('\n'),
  );
  const result = full.run('mobile', `require('node:assert/strict').equal(process.env.EXPO_NO_DOTENV,'1')`);
  assert.equal(result.status, 0, result.stderr);
});

test('mobile carries only declared optional iOS Firebase settings', () => {
  const f = fixture(
    [
      'EXPO_PUBLIC_API_BASE_URL=https://prod.invalid',
      'EXPO_PUBLIC_CONSOLE_URL=https://console.test:24443/console',
      'DIROOM_RELEASE_KEYSTORE_BASE64=Zml4dHVyZQ==',
      'DIROOM_RELEASE_PROPERTIES_BASE64=Zml4dHVyZQ==',
      'GOOGLE_SERVICES_JSON_BASE64=e30=',
      'GOOGLE_SERVICES_PLIST_BASE64=aW9z',
      'APNS_PRIVATE_KEY=must-not-reach-the-app',
    ].join('\n'),
  );
  const result = f.run(
    'mobile',
    `
    const assert=require('node:assert/strict');
    assert.equal(process.env.GOOGLE_SERVICES_PLIST_BASE64,'aW9z');
    assert.equal(process.env.APNS_PRIVATE_KEY,undefined);
  `,
  );
  assert.equal(result.status, 0, result.stderr);
});

test.each([
  ['extension', 'WXT'],
  ['mobile', 'EXPO_PUBLIC'],
])('%s requires its Console setting in provided and remote builds', (app, prefix) => {
  for (const mode of ['provided', 'remote']) {
    const f = fixture(`${prefix}_API_BASE_URL=https://api.test\n`);
    const result = f.run(app, 'console.log("BUILD_STARTED")', {
      DIROOM_BUILD_ENV: mode,
      [`${prefix}_API_BASE_URL`]: 'https://api.test',
      [`${prefix}_CONSOLE_URL`]: mode === 'remote' ? 'https://inherited.test/console' : '',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`missing ${prefix}_CONSOLE_URL`));
    assert.doesNotMatch(result.stdout, /BUILD_STARTED/);
  }
});
