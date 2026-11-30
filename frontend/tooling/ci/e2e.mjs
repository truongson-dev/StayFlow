// One job owns local builds and isolated disposable backends.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { owner, removeFixtures, sweepOrphans } from './cleanup.mjs';
import { run, stopAll, handleSignals } from './processes.mjs';
import { ensureWatchdog } from './watchdog.mjs';
import { portfolio } from './test-portfolio.mjs';
import { readImpactSelection, runtimePlan } from './test-impact.mjs';
import { runPipeline } from './e2e-pipeline.mjs';
import { shardCount } from './test-shards.mjs';

process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
const apps = JSON.parse(process.env.APPS);
const known = ['pwa', 'console', 'extension', 'mobile'];
if (!Array.isArray(apps) || !apps.length || apps.some((app) => !known.includes(app))) throw new Error('Invalid apps');
if (!['smoke', 'full'].includes(process.env.SUITE) || !['check', 'publish', 'promote'].includes(process.env.MODE))
  throw new Error('Missing suite/mode');
handleSignals();
const id = owner();
process.env.FE_DOCKER_NAMESPACE = id;
const results = {};
async function timed(name, task) {
  const begin = Date.now();
  let code;
  try {
    code = await task();
  } catch {
    console.error(`${name}: task failed unexpectedly`);
    code = 1;
  }
  results[name] = { code, seconds: Math.round((Date.now() - begin) / 1000) };
  console.info(`${name}: exit=${code}, ${results[name].seconds}s`);
  return code;
}
try {
  sweepOrphans();
  await ensureWatchdog(id);
  const catalog = portfolio();
  await writeFile('test-results/ci/test-portfolio.json', JSON.stringify(catalog, null, 2));
  const selection = readImpactSelection(process.env, apps);
  const plan = runtimePlan(apps, process.env.SUITE, selection);
  await writeFile('test-results/ci/test-impact.json', JSON.stringify(plan, null, 2));
  await runPipeline({
    apps,
    buildConcurrency: shardCount(process.env.FE_BUILD_WORKERS, 2),
    serviceConcurrency: shardCount(process.env.FE_SERVICE_WORKERS, 1),
    serviceLanes: plan.serviceLanes,
    componentUi: plan.componentUi,
    nativeEnabled: plan.native,
    journeyBackend: plan.journeyBackend,
    execute: (name, ready = true) =>
      timed(name, () => {
        if (!ready) return Promise.resolve(1);
        if (name.startsWith('build-')) {
          const app = name.slice(6);
          return run(
            'node',
            app === 'mobile' ? ['tooling/ci/mobile.mjs', 'build'] : ['tooling/ci/check.mjs', 'build', app],
          );
        }
        if (name === 'component-ui') return run('node', ['tooling/ci/ui-components.mjs']);
        if (name === 'backend')
          return (async () => {
            const prepare = await run('bash', ['tooling/ci/e2e.sh', 'prepare']);
            return prepare || run('bash', ['tooling/ci/backend.sh']);
          })();
        if (name === 'waydroid')
          return run('node', [
            process.env.FE_REMOTE_DEVICE === 'true' ? 'tooling/ci/remote-device.mjs' : 'tooling/ci/waydroid.mjs',
          ]);
        if (name === 'suites')
          return run(
            'node',
            results.backend?.code === 0 && plan.journeyBackend
              ? ['tooling/verification/run-headless-live.mjs', '--ci']
              : ['tooling/ci/e2e-suites.mjs'],
          );
        return run('node', ['tooling/verification/run-headless-live.mjs', '--service', name]);
      }),
    setBuiltApps: (built) => {
      process.env.FE_BUILT_APPS = JSON.stringify(built);
    },
  });
  if (process.env.MODE !== 'check' && Object.values(results).every((result) => result.code === 0)) {
    for (const app of apps.filter((app) => ['pwa', 'console'].includes(app)))
      await timed(`archive-${app}`, () => run('bash', ['tooling/ci/artifact.sh', 'pack', app]));
  }
} finally {
  await stopAll();
  removeFixtures(id);
  await writeFile('test-results/ci/e2e-timing.json', JSON.stringify(results, null, 2));
}
process.exitCode = Object.values(results).every((result) => result.code === 0) ? 0 : 1;
