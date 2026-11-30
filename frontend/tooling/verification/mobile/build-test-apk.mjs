// Test-only native build, isolated from ambient .env, release signing and Metro caches.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
if (process.version !== 'v24.15.0') throw new Error('Use the repository Node v24.15.0 toolchain');
const frontend = fileURLToPath(new URL('../../..', import.meta.url));
const mobile = resolve(frontend, 'app/mobile');
const temporary = mkdtempSync(resolve(tmpdir(), 'stayflow-mobile-build-'));
const env = Object.fromEntries(
  ['PATH', 'HOME', 'LANG', 'LC_ALL', 'JAVA_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT', 'GRADLE_USER_HOME'].flatMap(
    (key) => (process.env[key] ? [[key, process.env[key]]] : []),
  ),
);
Object.assign(env, {
  EXPO_NO_DOTENV: '1',
  EXPO_NO_TELEMETRY: '1',
  NODE_ENV: 'production',
  CI: '1',
  EXPO_PUBLIC_API_BASE_URL: 'http://127.0.0.1:18781',
  EXPO_PUBLIC_CONSOLE_URL: 'http://127.0.0.1:18782/console',
  EXPO_PUBLIC_ACCOMMODATION_ID: 'dev-hotel-b',
  EXPO_PUBLIC_ACCOMMODATION_NAME: 'An Nhiên Riverside',
  STAYFLOW_RELEASE_SIGNING: resolve(temporary, 'absent-release.properties'),
  TMPDIR: temporary,
  CMAKE_BUILD_PARALLEL_LEVEL: process.env.CI_CMAKE_WORKERS === '4' ? '4' : '2',
});
function run(program, args, cwd) {
  const result = spawnSync(program, args, { cwd, env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${program} failed (${result.status})`);
}
try {
  run(
    process.execPath,
    ['node_modules/expo/bin/cli', 'prebuild', '--platform', 'android', '--no-install', '--clean'],
    mobile,
  );
  const app = resolve(mobile, 'android/app');
  cpSync(resolve(mobile, 'tests/android'), resolve(app, 'src/test/java/com/diid/stayflow'), { recursive: true });
  const gradle = resolve(app, 'build.gradle');
  writeFileSync(
    gradle,
    readFileSync(gradle, 'utf8') +
      `
apply from: '../../../../tooling/ci/robolectric.gradle'
tasks.matching { it.name == "createBundleReleaseJsAndAssets" }.configureEach {
    inputs.property("ciApiBaseUrl", System.getenv("EXPO_PUBLIC_API_BASE_URL"))
    inputs.property("ciConsoleUrl", System.getenv("EXPO_PUBLIC_CONSOLE_URL"))
    inputs.property("ciAccommodationId", System.getenv("EXPO_PUBLIC_ACCOMMODATION_ID"))
    inputs.property("ciAccommodationName", System.getenv("EXPO_PUBLIC_ACCOMMODATION_NAME"))
}
`,
  );
  const manifest = resolve(app, 'src/main/AndroidManifest.xml');
  writeFileSync(
    manifest,
    readFileSync(manifest, 'utf8').replace(
      '<application ',
      '<application android:networkSecurityConfig="@xml/e2e_network_security" ',
    ),
  );
  mkdirSync(resolve(app, 'src/main/res/xml'), { recursive: true });
  writeFileSync(
    resolve(app, 'src/main/res/xml/e2e_network_security.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
`,
  );
  run(
    './gradlew',
    [
      ':app:assembleRelease',
      ...(process.argv.includes('--build-only') ? [] : [':app:testReleaseUnitTest']),
      '--build-cache',
      '--no-daemon',
      '--parallel',
      process.env.CI_ANDROID_WORKERS === '8' ? '--max-workers=8' : '--max-workers=4',
      '-PstayflowDebugSignedRelease=true',
      '-PreactNativeArchitectures=x86_64',
      '-Pkotlin.compiler.execution.strategy=in-process',
      process.env.CI_ANDROID_WORKERS === '8'
        ? '-Dorg.gradle.jvmargs=-Xmx6144m -XX:MaxMetaspaceSize=1024m -XX:ActiveProcessorCount=8'
        : '-Dorg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=768m -XX:ActiveProcessorCount=4',
      '--console=plain',
    ],
    resolve(mobile, 'android'),
  );
  run(
    'python3',
    [
      resolve(frontend, 'tooling/ci/verify-test-apk.py'),
      resolve(app, 'build/outputs/apk/release/app-release.apk'),
      resolve(mobile, 'node_modules/react-native/sdks/hermesc/linux64-bin/hermesc'),
    ],
    resolve(mobile, 'android'),
  );
  if (process.argv.includes('--build-only')) process.exitCode = 0;
  else {
    const reports = resolve(frontend, 'test-results/ci/mobile');
    mkdirSync(reports, { recursive: true });
    cpSync(resolve(app, 'build/test-results/testReleaseUnitTest'), resolve(reports, 'junit'), { recursive: true });
    run(
      process.env.MOBILE_E2E_PYTHON || 'python3',
      ['tooling/ci/android-report.py', resolve(reports, 'junit')],
      frontend,
    );
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
