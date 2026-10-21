// Suites share the backend process, never a browser context. No suite resets the database.
import { writeFile } from 'node:fs/promises';
import { readImpactSelection, runtimeTests } from './test-impact.mjs';
import { run, stopAll, handleSignals } from './processes.mjs';
import { runBrowserSuites } from './suite-pipeline.mjs';

handleSignals();
const apps = JSON.parse(process.env.FE_BUILT_APPS);
const plannedApps = JSON.parse(process.env.APPS ?? process.env.FE_BUILT_APPS);
const selection = readImpactSelection(process.env, plannedApps);
const enabled = (lane) => runtimeTests(lane, plannedApps, process.env.SUITE ?? 'smoke', selection).length > 0;
let results = {};
try {
  results = await runBrowserSuites({ apps, enabled, run });
} finally {
  await stopAll();
  await writeFile('test-results/ci/suites.json', JSON.stringify(results, null, 2));
}
process.exitCode = Object.values(results).every((result) => result.code === 0) ? 0 : 1;
