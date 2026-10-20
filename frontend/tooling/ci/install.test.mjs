import { afterEach, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { install } from './install.mjs';

const directories = [];
function fixture(body) {
  const directory = mkdtempSync(join(tmpdir(), 'stayflow-install-test-'));
  directories.push(directory);
  writeFileSync(join(directory, 'pnpm'), '#!/bin/sh\n' + body, { mode: 0o755 });
  return {
    ...process.env,
    FE_REMOTE_CACHE: undefined,
    PNPM_CACHE_HIT: undefined,
    PATH: `${directory}:${process.env.PATH}`,
    INSTALL_TEST: directory,
  };
}
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

it('terminates a hung installer and retries the same frozen install once', () => {
  const env = fixture(`
printf '%s\\n' "$*" >> "$INSTALL_TEST/calls"
if [ ! -f "$INSTALL_TEST/started" ]; then
  touch "$INSTALL_TEST/started"
  sleep 30
  touch "$INSTALL_TEST/escaped"
fi
`);
  expect(install({ timeoutSeconds: 1, env })).toBe(0);
  expect(readFileSync(join(env.INSTALL_TEST, 'calls'), 'utf8')).toBe(
    'install --frozen-lockfile --prefer-offline\ninstall --frozen-lockfile --prefer-offline\n',
  );
  expect(() => readFileSync(join(env.INSTALL_TEST, 'escaped'))).toThrow();
});

it('fails immediately for dependency or lockfile errors without retrying', () => {
  const env = fixture('echo called >> "$INSTALL_TEST/calls"\nexit 42\n');
  expect(install({ timeoutSeconds: 1, env })).toBe(42);
  expect(readFileSync(join(env.INSTALL_TEST, 'calls'), 'utf8')).toBe('called\n');
});

it('fails after two timed-out attempts', () => {
  const env = fixture('echo called >> "$INSTALL_TEST/calls"\nsleep 30\n');
  expect(install({ timeoutSeconds: 1, env })).toBe(124);
  expect(readFileSync(join(env.INSTALL_TEST, 'calls'), 'utf8')).toBe('called\ncalled\n');
});

it('uses only the store on an exact cache hit', () => {
  const env = { ...fixture('printf "%s\\n" "$*" > "$INSTALL_TEST/calls"'), PNPM_CACHE_HIT: 'true' };
  expect(install({ env })).toBe(0);
  expect(readFileSync(join(env.INSTALL_TEST, 'calls'), 'utf8')).toBe('install --frozen-lockfile --offline\n');
});

it('does not silently fetch when an offline cache is incomplete', () => {
  const env = { ...fixture('echo called >> "$INSTALL_TEST/calls"\nexit 1\n'), PNPM_CACHE_HIT: 'true' };
  expect(install({ env })).toBe(1);
  expect(readFileSync(join(env.INSTALL_TEST, 'calls'), 'utf8')).toBe('called\n');
});

it('reuses the provisioned remote store rather than creating a lease-local store', () => {
  const env = { ...fixture('printf "%s\\n" "$*" > "$INSTALL_TEST/calls"'), FE_REMOTE_CACHE: '/worker/cache' };
  expect(install({ env })).toBe(0);
  expect(readFileSync(join(env.INSTALL_TEST, 'calls'), 'utf8')).toBe(
    'install --frozen-lockfile --store-dir /worker/cache/pnpm --prefer-offline\n',
  );
});
