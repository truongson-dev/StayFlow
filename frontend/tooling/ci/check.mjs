// One command per job. Workflow dependencies own cross-job parallelism.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { portfolio, selectedTests } from './test-portfolio.mjs';
import { validateReport } from './test-report.mjs';
import { shardCount } from './test-shards.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
process.chdir(root);
const config = JSON.parse(readFileSync('tooling/ci/config.json', 'utf8'));
const reports = resolve('test-results/ci');
mkdirSync(reports, { recursive: true });
const apps = JSON.parse(process.env.APPS ?? '["console","extension","mobile","pwa"]');
const known = ['console', 'extension', 'mobile', 'pwa'];
if (!Array.isArray(apps) || !apps.length || apps.some((app) => !known.includes(app)))
  throw new Error('Invalid app selection');
const env = {
  ...process.env,
  CI: 'true',
  STAYFLOW_BUILD_ENV: 'provided',
  STAYFLOW_DEV_ENV: 'provided',
  NEXT_TELEMETRY_DISABLED: '1',
  PWA_API_BASE_URL: config.backendOrigin,
  CONSOLE_API_BASE_URL: config.backendOrigin,
  EXPO_PUBLIC_API_BASE_URL: config.publicOrigin,
  EXPO_PUBLIC_CONSOLE_URL: config.consoleUrl,
  WXT_API_BASE_URL: 'http://localhost:18763',
  WXT_CONSOLE_URL: 'http://localhost:18764/console',
  WXT_ACCOMMODATION_ID: 'hotel',
};
function run(program, args, extra = {}) {
  const result = spawnSync(program, args, { env: { ...env, ...extra }, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
function pnpm(...args) {
  run('pnpm', args);
}
const [command, app] = process.argv.slice(2);
switch (command) {
  case 'install':
    // Job-private node_modules, shared content-addressed package store only.
    run(process.execPath, ['tooling/ci/install.mjs']);
    break;
  case 'format':
    pnpm(
      'exec',
      'prettier',
      '--check',
      '--ignore-unknown',
      ...apps.map((name) => `app/${name}/**/*.{js,jsx,ts,tsx,mjs,cjs,json,css,scss,html,yml,yaml}`),
      'packages/**/*.{js,jsx,ts,tsx,mjs,cjs,json,css,scss,html,yml,yaml}',
      'tooling/**/*.{js,jsx,ts,tsx,mjs,cjs,json,css,scss,html,yml,yaml}',
      'package.json',
      'turbo.json',
      'vitest.config.ts',
    );
    break;
  case 'dependencies':
    run('bash', ['tooling/ci/scan.sh', 'dependencies']);
    break;
  case 'quality':
    run('git', ['diff', '--check']);
    pnpm(
      'exec',
      'eslint',
      ...apps.map((name) => `app/${name}/**/*.{js,jsx,ts,tsx,mjs,cjs,json,css,scss,html,yml,yaml}`),
      'packages/**/*.{js,jsx,ts,tsx,mjs,cjs,json,css,scss,html,yml,yaml}',
      'tooling/**/*.{js,jsx,ts,tsx,mjs,cjs,json,css,scss,html,yml,yaml}',
      'eslint.config.mjs',
      'vitest.config.ts',
      '--max-warnings=0',
    );
    break;
  case 'types':
    pnpm('contracts:check');
    pnpm('stayflow-rag:check');
    pnpm(
      'exec',
      'turbo',
      'run',
      'typecheck',
      '--concurrency=2',
      ...apps.flatMap((name) => ['--filter', `@repo/${name}...`]),
    );
    pnpm('typecheck:auth-live');
    break;
  case 'portfolio':
    writeFileSync(`${reports}/test-portfolio.json`, JSON.stringify(portfolio(), null, 2));
    break;
  case 'unit': {
    // `unit shipped`: only the code that ships inside the apps (app sources and packages), not the CI tooling tests.
    if (app !== undefined && app !== 'shipped') throw new Error('Usage: check.mjs unit [shipped]');
    const report = `${reports}/unit.json`;
    rmSync(report, { force: true });
    const files = selectedTests('small', apps).filter((file) => app !== 'shipped' || !file.startsWith('tooling/'));
    pnpm(
      'exec',
      'vitest',
      'run',
      ...files,
      `--maxWorkers=${shardCount(process.env.FE_UNIT_WORKERS, 2)}`,
      '--reporter=default',
      '--reporter=json',
      `--outputFile.json=${report}`,
    );
    validateReport(report, files);
    break;
  }
  case 'build':
    if (!known.includes(app)) throw new Error('Unknown app');
    run('pnpm', ['--filter', `@repo/${app}`, 'build'], {
      NEXT_PUBLIC_BASE_PATH: config.basePaths[app] ?? '',
    });
    break;
  case 'report':
    validateReport(app);
    break;
  case 'browser-version': {
    const { chromium } = await import('playwright');
    const version = JSON.parse(readFileSync('node_modules/playwright/package.json', 'utf8')).version;
    if (!config.playwrightImage.includes(`:v${version}-`)) throw new Error('Playwright package/image version mismatch');
    const executable = process.env.FE_BROWSER_EXECUTABLE || chromium.executablePath();
    const browser = await chromium.launch({ headless: true, executablePath: executable });
    console.info(`Browser available: ${browser.version()}`);
    await browser.close();
    break;
  }
  default:
    throw new Error(
      'Usage: check.mjs install|format|quality|types|portfolio|unit [shipped]|build APP|report FILE|browser-version',
    );
}
