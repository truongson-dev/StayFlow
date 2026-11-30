// Components and real-backend browser journeys share one global process budget.
// Each journey owns its database and OTP mail sink; components own synthetic fixtures.
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { boundarySuites, allApps } from './test-portfolio.mjs';
import { readImpactSelection, runtimeTests } from './test-impact.mjs';
import { validateReport } from './test-report.mjs';
import { boundedMap, mergeReports, partitionTests, shardCount } from './test-shards.mjs';
import { run, stopAll } from './processes.mjs';
import { privateExtensionBuild } from '../verification/extension-private-build.mjs';

let cancelled = false;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    cancelled = true;
    void stopAll();
  });
const lanes = process.argv.slice(2);
if (
  !lanes.length ||
  new Set(lanes).size !== lanes.length ||
  lanes.some((lane) => {
    const suite = boundarySuites[lane];
    return !(
      (suite?.tier === 'component' && suite.fixture === 'synthetic-http') ||
      (suite?.tier === 'journey' && suite.fixture === 'disposable-backend')
    );
  })
)
  throw new Error('Expected unique browser component or journey lanes');
if (lanes.some((lane) => boundarySuites[lane].fixture === 'disposable-backend') && !process.env.FE_HEADLESS_LIVE_URL)
  throw new Error('Browser journeys require the caller-owned disposable backend');
const apps = JSON.parse(process.env.APPS ?? JSON.stringify(allApps));
const selection = readImpactSelection(process.env, apps);
const concurrency = shardCount(process.env.FE_BROWSER_SHARDS, 3);
const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
const output = 'test-results/ci';
const historyPath = process.env.FE_TEST_TIMINGS ?? `${output}/browser-timings.json`;
let history = {};
try {
  history = JSON.parse(await readFile(historyPath, 'utf8'));
} catch {
  /* Cold or corrupt hints never skip tests. */
}
if (!history || typeof history !== 'object' || Array.isArray(history)) history = {};
await mkdir(output, { recursive: true });
const selected = Object.fromEntries(
  lanes.map((lane) => [lane, runtimeTests(lane, apps, process.env.SUITE ?? 'smoke', selection)]),
);
const jobs = lanes.flatMap((lane) =>
  partitionTests(selected[lane], concurrency, history).map((group, index) => ({ ...group, lane, index })),
);
jobs.sort((a, b) => b.seconds - a.seconds || a.lane.localeCompare(b.lane) || a.index - b.index);
await writeFile(`${output}/browser-shard-plan.json`, JSON.stringify({ concurrency, selected, jobs }, null, 2));
for (const lane of lanes) await rm(`${output}/${lane}.json`, { force: true });
let results;
try {
  results = await boundedMap(jobs, concurrency, async (job) => {
    if (cancelled) throw new Error('Browser shard run cancelled');
    const directory = `${output}/browser-shards/${job.lane}-${job.index}`;
    await rm(directory, { recursive: true, force: true });
    await mkdir(directory, { recursive: true });
    const report = `${directory}/result.json`;
    const fixture = job.lane === 'component-extension' ? await privateExtensionBuild() : null;
    const start = Date.now();
    try {
      if (cancelled) throw new Error('Browser shard run cancelled');
      const journey = boundarySuites[job.lane].fixture === 'disposable-backend';
      const testArgs = [
        ...job.files,
        ...(journey ? [] : ['--fileParallelism=false', '--testTimeout=15000']),
        '--reporter=default',
        '--reporter=json',
        `--outputFile.json=${report}`,
      ];
      const code = await run(
        journey ? 'node' : 'pnpm',
        journey ? ['tooling/verification/run-headless-live.mjs', ...testArgs] : ['exec', 'vitest', 'run', ...testArgs],
        {
          ...boundarySuites[job.lane].env,
          // Concurrent journeys use the same seeded actors. Sharing their OTP
          // sink/session state races authentication even with separate browsers.
          ...(journey ? { FE_HEADLESS_PORT: '' } : {}),
          FE_BROWSER_REPORT_DIR: resolve(directory, 'diagnostics'),
          FE_PWA_PREBUILT: '1',
          NEXT_PUBLIC_BASE_PATH: config.basePaths[boundarySuites[job.lane].apps[0]] ?? '',
          ...(fixture?.env ?? {}),
        },
      );
      const data = JSON.parse(await readFile(report, 'utf8'));
      // Even failed runs must account for all selected files; failure remains blocking.
      mergeReports([data], job.files);
      return { lane: job.lane, code, seconds: (Date.now() - start) / 1000, data };
    } finally {
      await fixture?.cleanup();
    }
  });
  let failed = cancelled || results.some((result) => result.error || result.code !== 0);
  for (const lane of lanes) {
    try {
      const merged = mergeReports(
        results.filter((result) => result.lane === lane).map((result) => result.data),
        selected[lane],
      );
      const path = `${output}/${lane}.json`;
      await writeFile(path, JSON.stringify(merged));
      validateReport(path, selected[lane]);
    } catch (error) {
      failed = true;
      console.error(`${lane}: ${error.message}`);
    }
  }
  for (const result of results)
    for (const file of result.data?.testResults ?? []) {
      const key = relative(resolve('.'), resolve(file.name)).replaceAll('\\', '/');
      const seconds = (file.endTime - file.startTime) / 1000;
      if (Number.isFinite(seconds) && seconds > 0) history[key] = seconds;
    }
  await mkdir(dirname(historyPath), { recursive: true });
  await writeFile(historyPath, JSON.stringify(history, null, 2));
  process.exitCode = failed ? 1 : 0;
} finally {
  await stopAll();
  await writeFile(
    `${output}/browser-shard-results.json`,
    JSON.stringify(results?.map(({ lane, code, seconds, error }) => ({ lane, code, seconds, error })) ?? [], null, 2),
  );
}
