// Native iOS verification: embedded release bundle, locally signed Simulator build and real XCTest UI assertions.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'darwin') throw new Error('iOS verification requires macOS');
if (process.version !== 'v24.15.0') throw new Error('Use the repository Node v24.15.0 toolchain');
const frontend = fileURLToPath(new URL('../../..', import.meta.url));
const mobile = resolve(frontend, 'app/mobile');
const reports = resolve(frontend, 'test-results/ios');
const simulator = process.env.STAYFLOW_IOS_SIMULATOR_UDID;
if (!simulator) throw new Error('STAYFLOW_IOS_SIMULATOR_UDID must identify the dedicated CI Simulator');
const bundle = JSON.parse(readFileSync(resolve(mobile, 'app.json'), 'utf8')).expo.ios.bundleIdentifier;
if (!bundle) throw new Error('The mobile iOS bundle identifier is missing');
const env = Object.fromEntries(
  ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TMPDIR', 'DEVELOPER_DIR', 'NODE_OPTIONS'].flatMap((key) =>
    process.env[key] ? [[key, process.env[key]]] : [],
  ),
);
Object.assign(env, {
  LANG: 'en_US.UTF-8',
  LC_ALL: 'en_US.UTF-8',
  NODE_ENV: 'production',
  CI: '1',
  EXPO_NO_DOTENV: '1',
  EXPO_NO_TELEMETRY: '1',
  EXPO_PUBLIC_API_BASE_URL: 'http://127.0.0.1:18781',
  EXPO_PUBLIC_CONSOLE_URL: 'http://127.0.0.1:18782/console',
  EXPO_PUBLIC_ACCOMMODATION_ID: '',
  EXPO_PUBLIC_ACCOMMODATION_NAME: 'StayFlow CI',
  RCT_NO_LAUNCH_PACKAGER: '1',
  NODE_BINARY: process.execPath,
});

function run(command, args, { cwd = mobile, log, capture = false, tolerateFailure = false, extraEnv = {} } = {}) {
  const file = log ? openSync(resolve(reports, log), 'w', 0o600) : undefined;
  console.info(`iOS: ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd,
    env: { ...env, ...extraEnv },
    encoding: 'utf8',
    stdio: file === undefined ? (capture ? 'pipe' : 'inherit') : ['ignore', file, file],
    timeout: 60 * 60 * 1000,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (file !== undefined) closeSync(file);
  if (result.status !== 0 && !tolerateFailure) {
    if (log) console.error(readFileSync(resolve(reports, log), 'utf8').split('\n').slice(-70).join('\n'));
    throw new Error(`${command} failed (${result.status ?? result.error?.message ?? result.signal})`);
  }
  return result;
}

function shutdown() {
  run('xcrun', ['simctl', 'shutdown', simulator], { tolerateFailure: true });
  const devices = JSON.parse(run('xcrun', ['simctl', 'list', 'devices', '--json'], { capture: true }).stdout);
  const device = Object.values(devices.devices)
    .flat()
    .find((item) => item.udid === simulator);
  if (device?.state !== 'Shutdown') throw new Error('CI Simulator shutdown is unconfirmed');
}

if (process.argv.includes('--cleanup')) {
  shutdown();
} else {
  mkdirSync(reports, { recursive: true });
  for (const name of ['pods.log', 'build.log', 'ui.log', 'ui.xcresult', 'ui-summary.json', 'source.json'])
    rmSync(resolve(reports, name), { recursive: true, force: true });
  try {
    if (run('pnpm', ['--version'], { capture: true }).stdout.trim() !== '11.25.0')
      throw new Error('Use the repository pnpm 11.25.0 toolchain');
    if (run('pod', ['--version'], { capture: true }).stdout.trim() !== '1.17.0')
      throw new Error('Use the provisioned CocoaPods 1.17.0 toolchain');
    run('xcodebuild', ['-checkFirstLaunchStatus']);
    run(process.execPath, ['node_modules/expo/bin/cli', 'prebuild', '--platform', 'ios', '--no-install', '--clean']);
    run('pod', ['install'], { cwd: resolve(mobile, 'ios'), log: 'pods.log' });
    const projectName = readdirSync(resolve(mobile, 'ios')).find((name) => name.endsWith('.xcodeproj'));
    const workspaceName = readdirSync(resolve(mobile, 'ios')).find((name) => name.endsWith('.xcworkspace'));
    if (!projectName || !workspaceName) throw new Error('Expo did not create an iOS project and workspace');
    const brew = run('brew', ['--prefix', 'cocoapods'], { capture: true }).stdout.trim();
    const ruby = run('brew', ['--prefix', 'ruby'], { capture: true }).stdout.trim();
    run(
      resolve(ruby, 'bin/ruby'),
      [
        resolve(frontend, 'tooling/verification/mobile/prepare-ios-tests.rb'),
        resolve(mobile, 'ios', projectName),
        resolve(mobile, 'tests/ios/LaunchTests.swift'),
      ],
      { extraEnv: { GEM_HOME: resolve(brew, 'libexec') } },
    );
    const derived = resolve(reports, 'derived-data');
    const buildArgs = [
      '-workspace',
      resolve(mobile, 'ios', workspaceName),
      '-scheme',
      'StayFlowCI',
      '-configuration',
      'Release',
      '-sdk',
      'iphonesimulator',
      '-derivedDataPath',
      derived,
      '-jobs',
      '2',
      'CODE_SIGNING_ALLOWED=YES',
      'CODE_SIGN_IDENTITY=-',
      'IPHONEOS_DEPLOYMENT_TARGET=15.1',
      'ARCHS=arm64',
    ];
    run('xcodebuild', [...buildArgs, '-destination', 'generic/platform=iOS Simulator', 'build-for-testing'], {
      log: 'build.log',
    });
    const products = resolve(derived, 'Build/Products/Release-iphonesimulator');
    const app = readdirSync(products).find((name) => name.endsWith('.app') && !name.endsWith('-Runner.app'));
    if (!app || !existsSync(resolve(products, app, 'main.jsbundle')))
      throw new Error('The checked app must contain its JavaScript bundle and run without Metro');
    run('xcrun', ['simctl', 'bootstatus', simulator, '-b']);
    run('xcrun', ['simctl', 'uninstall', simulator, bundle], { tolerateFailure: true });
    run(
      'xcodebuild',
      [
        ...buildArgs,
        '-destination',
        `platform=iOS Simulator,id=${simulator}`,
        '-parallel-testing-enabled',
        'NO',
        '-test-timeouts-enabled',
        'YES',
        '-default-test-execution-time-allowance',
        '120',
        '-maximum-test-execution-time-allowance',
        '180',
        '-collect-test-diagnostics',
        'never',
        '-resultBundlePath',
        resolve(reports, 'ui.xcresult'),
        'test-without-building',
      ],
      { log: 'ui.log' },
    );
    const summary = JSON.parse(
      run('xcrun', ['xcresulttool', 'get', 'test-results', 'summary', '--path', resolve(reports, 'ui.xcresult')], {
        capture: true,
      }).stdout,
    );
    writeFileSync(resolve(reports, 'ui-summary.json'), JSON.stringify(summary, null, 2));
    if (summary.passedTests !== 2 || summary.failedTests !== 0 || summary.skippedTests !== 0)
      throw new Error('Both native iOS UI tests must pass without failures or skips');
    writeFileSync(
      resolve(reports, 'source.json'),
      JSON.stringify(
        {
          source: process.env.SOURCE_SHA ?? 'local-check',
          bundle,
          simulator,
          node: process.version,
          cocoaPodsPrefix: brew,
          verification: ['release-simulator-build', 'native-sign-in-fields', 'vietnamese-language-persistence'],
        },
        null,
        2,
      ),
    );
    console.info('iOS release build and both XCTest UI tests passed');
  } finally {
    shutdown();
  }
}
