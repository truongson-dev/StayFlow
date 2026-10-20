// One global browser budget includes both synthetic components and real-backend journeys.
import { boundarySuites } from './test-portfolio.mjs';

export async function runBrowserSuites({ apps, enabled, run }) {
  const results = {};
  async function timed(name, args) {
    const start = Date.now();
    const code = await run('node', args);
    results[name] = { code, seconds: Math.round((Date.now() - start) / 1000) };
  }
  // Route probes also start browser hosts. Finish them before leasing browser workers.
  await Promise.all(
    apps
      .filter((app) => ['pwa', 'console'].includes(app))
      .map((app) => timed(`routes-${app}`, ['tooling/ci/routes.mjs', app])),
  );
  const lanes = Object.entries(boundarySuites)
    .filter(
      ([, suite]) =>
        suite.apps.some((app) => apps.includes(app)) &&
        ((suite.tier === 'component' && suite.fixture === 'synthetic-http') ||
          (suite.tier === 'journey' && suite.fixture === 'disposable-backend')),
    )
    .map(([lane]) => lane)
    .filter(enabled);
  const work = [];
  if (lanes.length) work.push(timed('browser', ['tooling/ci/browser-shards.mjs', ...lanes]));
  if (apps.includes('mobile')) work.push(timed('mobile', ['tooling/ci/mobile.mjs', 'test']));
  await Promise.all(work);
  return results;
}
