import { afterEach, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const frontend = fileURLToPath(new URL('../../', import.meta.url));
const directories = [];
afterEach(() => directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true })));

it('release:dev uses local env with release bundling; release still fetches prod and missing dev fails closed', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'diroom-android-env-'));
  directories.push(directory);
  for (const file of [
    'app/mobile/android.sh',
    'app/mobile/scripts/with-build-env.cjs',
    'tooling/build/with-development-env.cjs',
    'tooling/build/with-production-env.cjs',
  ]) {
    mkdirSync(dirname(resolve(directory, file)), { recursive: true });
    copyFileSync(resolve(frontend, file), resolve(directory, file));
  }
  for (const dir of ['bin', 'sdk/platforms', 'app/mobile/android', 'env'])
    mkdirSync(resolve(directory, dir), { recursive: true });
  const executable = (file, content) => writeFileSync(resolve(directory, file), content, { mode: 0o700 });
  executable('bin/java', '#!/bin/sh\nexit 0\n');
  executable('bin/ssh', '#!/bin/sh\ntouch "$FIXTURE_ROOT/ssh-called"\nexit 1\n');
  executable(
    'app/mobile/android/gradlew',
    `#!/bin/sh
node -e 'require("node:fs").writeFileSync(process.env.FIXTURE_ROOT+"/observed.json", JSON.stringify({api:process.env.EXPO_PUBLIC_API_BASE_URL,consoleUrl:process.env.EXPO_PUBLIC_CONSOLE_URL,mode:process.env.NODE_ENV,dotenv:process.env.EXPO_NO_DOTENV,args:process.argv.slice(1)}))' "$@"
mkdir -p app/build/outputs/apk/release
printf fixture > app/build/outputs/apk/release/app-release.apk
`,
  );
  const envFile = resolve(directory, 'env/mobile.development.env');
  writeFileSync(
    envFile,
    'EXPO_PUBLIC_API_BASE_URL=https://stale.test\nEXPO_PUBLIC_CONSOLE_URL=https://console.test:24443/console\n',
  );
  const run = (command) =>
    spawnSync('bash', [resolve(directory, 'app/mobile/android.sh'), command], {
      encoding: 'utf8',
      env: {
        PATH: `${directory}/bin:${process.env.PATH}`,
        JAVA_HOME: directory,
        ANDROID_HOME: `${directory}/sdk`,
        FIXTURE_ROOT: directory,
        DIROOM_DEVELOPMENT_ENV_DIR: `${directory}/env`,
        DIROOM_DEV_API_URL: 'https://dev.test:21003',
      },
    });
  const dev = run('release:dev');
  expect(dev.status, dev.stderr).toBe(0);
  const observed = JSON.parse(readFileSync(resolve(directory, 'observed.json'), 'utf8'));
  expect(observed).toMatchObject({
    api: 'https://dev.test:21003',
    consoleUrl: 'https://console.test:24443/console',
    mode: 'production',
    dotenv: '1',
  });
  expect(observed.args).toContain(':app:assembleRelease');
  expect(observed.args).toContain(':app:createBundleReleaseJsAndAssets');
  expect(observed.args).toContain('--rerun');
  expect(existsSync(resolve(directory, 'ssh-called'))).toBe(false);
  rmSync(envFile);
  expect(run('release:dev').status).not.toBe(0);
  expect(existsSync(resolve(directory, 'ssh-called'))).toBe(false);
  expect(run('release').status).not.toBe(0);
  expect(existsSync(resolve(directory, 'ssh-called'))).toBe(true);
});
