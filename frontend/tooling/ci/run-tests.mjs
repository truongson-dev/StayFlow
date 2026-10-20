// Runs one explicit lane. The caller owns any database, app build or UI preview.
import { mkdir, rm } from 'node:fs/promises';
import { allApps, boundarySuites } from './test-portfolio.mjs';
import { readImpactSelection, runtimeTests } from './test-impact.mjs';
import { validateReport } from './test-report.mjs';
import { handleSignals, run, stopAll } from './processes.mjs';

handleSignals();
const lane = process.argv[2];
const apps = JSON.parse(process.env.APPS ?? JSON.stringify(allApps));
const selection = readImpactSelection(process.env, apps);
const files = runtimeTests(lane, apps, process.env.SUITE ?? 'smoke', selection);
if (!files.length) throw new Error(`No selected tests for required lane ${lane}`);
const definition = boundarySuites[lane];
if (definition.fixture === 'disposable-backend' && !process.env.FE_HEADLESS_LIVE_URL)
  throw new Error(`${lane} requires its disposable backend`);
await mkdir('test-results/ci', { recursive: true });
const report = `test-results/ci/${lane}.json`;
await rm(report, { force: true });
try {
  const code = await run(
    'pnpm',
    [
      'exec',
      'vitest',
      'run',
      ...files,
      '--fileParallelism=false',
      '--testTimeout=15000',
      '--reporter=default',
      '--reporter=json',
      `--outputFile.json=${report}`,
    ],
    definition.env ?? {},
  );
  if (code) process.exitCode = code;
  else validateReport(report, files);
} finally {
  await stopAll();
}
