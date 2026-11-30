import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, cpSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const loader = fileURLToPath(new URL('./with-development-env.cjs', import.meta.url));
const directories = [];
function execute(app, values, env = {}, inspect = [], entry = loader) {
  const directory = mkdtempSync(resolve(tmpdir(), 'diroom-dev-env-test-'));
  directories.push(directory);
  if (values !== null) writeFileSync(resolve(directory, `${app}.development.env`), values, { mode: 0o600 });
  return spawnSync(
    process.execPath,
    [
      entry,
      app,
      process.execPath,
      '-e',
      `console.log(JSON.stringify(Object.fromEntries(${JSON.stringify(inspect)}.map(key=>[key,process.env[key]]))))`,
    ],
    {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        DIROOM_DEVELOPMENT_ENV_DIR: directory,
        DIROOM_DEV_STATE_DIR: resolve(directory, 'state'),
        ...env,
      },
    },
  );
}
function output(result) {
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout.trim().split('\n').at(-1));
}
afterEach(() => directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true })));

describe('development instance env', () => {
  it('uses central settings and does not import unrelated secret/control keys', () => {
    const result = execute(
      'extension',
      'WXT_API_BASE_URL=http://central.test\nWXT_CONSOLE_URL=https://console.test:24443/console\nWXT_ACCOMMODATION_ID=\nNODE_OPTIONS=--invalid-option\nBACKEND_SECRET=hidden\n',
      {
        WXT_API_BASE_URL: 'http://inherited.test',
        WXT_ACCOMMODATION_ID: 'wrong',
        DIROOM_DEV_API_URL: 'http://central.test',
      },
      ['WXT_API_BASE_URL', 'WXT_CONSOLE_URL', 'WXT_ACCOMMODATION_ID', 'NODE_OPTIONS', 'BACKEND_SECRET'],
    );
    expect(output(result)).toEqual({
      WXT_API_BASE_URL: 'http://central.test',
      WXT_CONSOLE_URL: 'https://console.test:24443/console',
      WXT_ACCOMMODATION_ID: '',
    });
  });
  it('fails before running the child when the file is missing', () => {
    const result = execute('pwa', null, { PWA_API_BASE_URL: 'http://inherited.test' });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
  });
  it('fails when the file omits a required value even if inherited', () => {
    const result = execute('pwa', '', { PWA_API_BASE_URL: 'http://inherited.test' });
    expect(result.status).not.toBe(0);
  });
  it('overrides only the instance API/listener while retaining the selected hotel', () => {
    const result = execute(
      'extension',
      'WXT_API_BASE_URL=http://central.test\nWXT_CONSOLE_URL=https://console.test:24443/console\nWXT_ACCOMMODATION_ID=hotel-a\n',
      { DIROOM_DEV_API_URL: 'https://feature.test:21003', DIROOM_DEV_FRONTEND_PORT: '21010' },
      ['WXT_API_BASE_URL', 'WXT_ACCOMMODATION_ID', 'WXT_DEV_SERVER_PORT', 'WXT_DEV_SERVER_ORIGIN'],
    );
    expect(output(result)).toEqual({
      WXT_API_BASE_URL: 'https://feature.test:21003',
      WXT_ACCOMMODATION_ID: 'hotel-a',
      WXT_DEV_SERVER_PORT: '21010',
      WXT_DEV_SERVER_ORIGIN: 'http://localhost:21010',
    });
  });
  it('configures Mobile API, Metro and disables dotenv fallback', () => {
    const result = execute(
      'mobile',
      'EXPO_PUBLIC_API_BASE_URL=http://central.test\nEXPO_PUBLIC_CONSOLE_URL=https://console.test:24443/console\n',
      { DIROOM_DEV_API_URL: 'https://feature.test:21003', DIROOM_DEV_FRONTEND_PORT: '21011' },
      ['EXPO_PUBLIC_API_BASE_URL', 'RCT_METRO_PORT', 'EXPO_NO_DOTENV'],
    );
    expect(output(result)).toEqual({
      EXPO_PUBLIC_API_BASE_URL: 'https://feature.test:21003',
      RCT_METRO_PORT: '21011',
      EXPO_NO_DOTENV: '1',
    });
  });
  it('rejects API overrides with credentials, paths or non-HTTP protocols', () => {
    for (const url of ['https://user:password@host.test', 'https://host.test/api', 'file:///tmp/x']) {
      expect(execute('pwa', 'PWA_API_BASE_URL=http://central.test\n', { DIROOM_DEV_API_URL: url }).status).not.toBe(0);
    }
  });
  it('rejects invalid instance ports', () => {
    for (const port of ['80', '65536', 'abc']) {
      expect(
        execute('pwa', 'PWA_API_BASE_URL=http://central.test\n', { DIROOM_DEV_FRONTEND_PORT: port }).status,
      ).not.toBe(0);
    }
  });
  it('provided mode does not depend on the dev server files', () => {
    expect(
      output(
        execute('pwa', null, { DIROOM_DEV_ENV: 'provided', PWA_API_BASE_URL: 'http://fixture.test' }, [
          'PWA_API_BASE_URL',
        ]),
      ),
    ).toEqual({ PWA_API_BASE_URL: 'http://fixture.test' });
  });
});

function checkout(apiPort, backendPort, name) {
  // macOS exposes /var through /private/var; the lifecycle compares canonical paths.
  const repo = realpathSync(mkdtempSync(resolve(tmpdir(), 'diroom-checkout-')));
  directories.push(repo);
  const source = fileURLToPath(new URL('../../../', import.meta.url));
  for (const file of [
    'frontend/tooling/build/with-development-env.cjs',
    'infrastructure/deployment/development/lifecycle.py',
    'infrastructure/deployment/development/lib',
  ]) {
    mkdirSync(resolve(repo, file, '..'), { recursive: true });
    cpSync(resolve(source, file), resolve(repo, file), { recursive: true });
  }
  const instance = name || 'work-' + createHash('sha256').update(repo).digest('hex').slice(0, 10);
  const project = `diroom-dev-u${process.getuid()}-${instance}`;
  const state = resolve(repo, 'state');
  const directory = resolve(state, project);
  mkdirSync(directory, { recursive: true });
  const record = {
    uid: String(process.getuid()),
    project,
    worktree: repo,
    urls: { api: `https://host.test:${apiPort}`, console: `https://host.test:${apiPort + 2}` },
    ports: { backend: backendPort },
  };
  const recordPath = resolve(directory, 'instance.json');
  writeFileSync(recordPath, JSON.stringify(record));
  return {
    entry: resolve(repo, 'frontend/tooling/build/with-development-env.cjs'),
    env: { DIROOM_DEV_STATE_DIR: state, ...(name ? { DIROOM_DEV_INSTANCE: name } : {}) },
    record,
    recordPath,
  };
}
describe('checkout endpoint resolution', () => {
  const consoleSetting = (app) =>
    app === 'extension'
      ? 'WXT_CONSOLE_URL=https://console.test/console\n'
      : app === 'mobile'
        ? 'EXPO_PUBLIC_CONSOLE_URL=https://console.test/console\n'
        : '';
  const cases = [
    ['extension', 'WXT_API_BASE_URL'],
    ['mobile', 'EXPO_PUBLIC_API_BASE_URL'],
    ['pwa', 'PWA_API_BASE_URL'],
    ['console', 'CONSOLE_API_BASE_URL'],
  ];
  it('resolves every app independently in two checkout paths', () => {
    for (const [api, backend] of [
      [21003, 21001],
      [21019, 21017],
    ]) {
      const fixture = checkout(api, backend);
      for (const [app, key] of cases) {
        const values = `${key}=http://stale.test:9443\n${consoleSetting(app)}`;
        const result = output(execute(app, values, fixture.env, [key], fixture.entry));
        expect(result[key]).toBe(
          ['extension', 'mobile'].includes(app) ? `https://host.test:${api}` : `http://127.0.0.1:${backend}`,
        );
      }
    }
    // Ten sequential child processes; a loaded CI runner needs more than the 5 s default.
  }, 20000);
  it('supports named instances and rejects another worktree or owner', () => {
    const fixture = checkout(21035, 21033, 'alice');
    expect(
      output(
        execute(
          'extension',
          'WXT_API_BASE_URL=http://stale.test\nWXT_CONSOLE_URL=https://stale-console.test',
          fixture.env,
          ['WXT_API_BASE_URL'],
          fixture.entry,
        ),
      ).WXT_API_BASE_URL,
    ).toBe('https://host.test:21035');
    for (const change of [{ worktree: '/other-checkout' }, { uid: '99999999' }]) {
      writeFileSync(fixture.recordPath, JSON.stringify({ ...fixture.record, ...change }));
      const result = execute(
        'extension',
        'WXT_API_BASE_URL=http://stale.test\nWXT_CONSOLE_URL=https://stale-console.test',
        fixture.env,
        [],
        fixture.entry,
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toMatch(/another worktree|ownership/);
    }
  });
  it('fails closed without an instance instead of using the stale env endpoint', () => {
    const result = execute(
      'extension',
      'WXT_API_BASE_URL=http://stale.test\nWXT_CONSOLE_URL=https://stale-console.test',
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Instance not configured');
  });
  it('explicit API wins for every app', () => {
    const fixture = checkout(21103, 21101);
    for (const [app, key] of cases) {
      const result = output(
        execute(
          app,
          `${key}=http://stale.test\n${consoleSetting(app)}`,
          { ...fixture.env, DIROOM_DEV_API_URL: 'https://override.test:25003' },
          [key],
          fixture.entry,
        ),
      );
      expect(result[key]).toBe('https://override.test:25003');
    }
  });
  it('provided mode works for all apps without local state', () => {
    for (const [app, key] of cases) {
      expect(
        output(
          execute(
            app,
            null,
            {
              DIROOM_DEV_ENV: 'provided',
              [key]: 'http://ci.test',
              ...(app === 'extension' ? { WXT_CONSOLE_URL: 'http://console.test' } : {}),
              ...(app === 'mobile' ? { EXPO_PUBLIC_CONSOLE_URL: 'http://console.test' } : {}),
            },
            [key],
          ),
        )[key],
      ).toBe('http://ci.test');
    }
  });
});

it.each([
  ['extension', 'WXT'],
  ['mobile', 'EXPO_PUBLIC'],
])('%s requires Console configuration without an API-derived fallback', (app, prefix) => {
  for (const mode of ['local', 'provided']) {
    const result = execute(app, `${prefix}_API_BASE_URL=https://api.test\n`, {
      DIROOM_DEV_ENV: mode,
      [`${prefix}_API_BASE_URL`]: 'https://api.test',
      [`${prefix}_CONSOLE_URL`]: mode === 'local' ? 'https://inherited.test/console' : '',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`missing ${prefix}_CONSOLE_URL`);
  }
});

it.each([
  ['extension', 'WXT'],
  ['mobile', 'EXPO_PUBLIC'],
])('%s resolves the independently recorded Console base and explicit override', (app, prefix) => {
  const fixture = checkout(21003, 21001);
  fixture.record.urls.console = 'https://console.test:29999/custom';
  writeFileSync(fixture.recordPath, JSON.stringify(fixture.record));
  const values = `${prefix}_API_BASE_URL=https://stale.test\n${prefix}_CONSOLE_URL=https://stale-console.test\n`;
  const key = `${prefix}_CONSOLE_URL`;
  expect(output(execute(app, values, fixture.env, [key], fixture.entry))[key]).toBe(
    'https://console.test:29999/custom',
  );
  expect(
    output(
      execute(
        app,
        values,
        {
          ...fixture.env,
          DIROOM_DEV_CONSOLE_URL: 'http://explicit-console.test:3010',
        },
        [key],
        fixture.entry,
      ),
    )[key],
  ).toBe('http://explicit-console.test:3010');
});
