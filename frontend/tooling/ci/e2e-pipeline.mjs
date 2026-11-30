// Dependency scheduling only; commands, timing and cleanup belong to e2e.mjs.
import { boundedMap, shardCount } from './test-shards.mjs';
export async function runPipeline({
  apps,
  serviceLanes,
  execute,
  setBuiltApps,
  componentUi = true,
  nativeEnabled = apps.includes('mobile'),
  journeyBackend = false,
  buildConcurrency = 2,
  serviceConcurrency = 1,
}) {
  shardCount(buildConcurrency);
  shardCount(serviceConcurrency);
  const completed = new Map();
  let mobileBuilt;
  const mobile = new Promise((resolve) => {
    mobileBuilt = resolve;
  });
  // APK gates the longest sequential device lane; start it before web builds.
  const pending = [...apps].sort((left, right) => Number(right === 'mobile') - Number(left === 'mobile'));
  async function builder() {
    while (pending.length) {
      const app = pending.shift();
      const code = await execute(`build-${app}`);
      completed.set(app, code);
      if (app === 'mobile') mobileBuilt(code);
    }
  }
  const backend = serviceLanes.length || nativeEnabled || journeyBackend ? execute('backend') : Promise.resolve(1);
  const services = backend.then(async (code) => {
    if (code) return;
    await boundedMap(serviceLanes, serviceConcurrency, (lane) => execute(lane));
  });
  // Native journeys need the APK and backend, but no browser results.
  // Each invocation owns independent database, mail and media fixtures.
  const native = nativeEnabled
    ? Promise.all([backend, mobile]).then(([be, apk]) => execute('waydroid', be === 0 && apk === 0))
    : Promise.resolve();
  const browser = Promise.all([
    ...Array.from({ length: Math.min(apps.length, buildConcurrency) }, () => builder()),
    backend,
  ]).then(async () => {
    setBuiltApps(apps.filter((app) => completed.get(app) === 0));
    // Preview transforms and browser assertions share the worker CPU with the compilers.
    // Finish builds before starting their deadlines, while native and service fixtures keep their own lifecycle.
    if (componentUi) await execute('component-ui');
    await execute('suites');
  });
  // The caller must not remove fixtures while either branch is still using them.
  await Promise.all([browser, native, services]);
}
