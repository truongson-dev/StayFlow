// Classify by the boundary under test, not by whether a test happens to use a browser.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const frontendRoot = fileURLToPath(new URL('../..', import.meta.url));
export const allApps = ['console', 'extension', 'mobile', 'pwa'];
// Shared with the sparse Python planner; runtime discovery still rejects unregistered tests.
export const boundarySuites = JSON.parse(readFileSync(new URL('./test-portfolio.json', import.meta.url), 'utf8'));

export function discoverTests(root = frontendRoot) {
  const files = [];
  function walk(directory) {
    if (!existsSync(resolve(root, directory))) return;
    for (const entry of readdirSync(resolve(root, directory), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (/\.test\.(?:ts|tsx|mjs)$/.test(entry.name)) files.push(path);
    }
  }
  for (const app of allApps) walk(`app/${app}/src`);
  walk('packages');
  walk('tooling');
  return files.sort();
}

export function classifyTests(files, suites, readSource) {
  const registered = new Map();
  for (const [name, suite] of Object.entries(suites)) {
    for (const file of [...suite.files, ...(suite.fullFiles ?? [])]) {
      if (!files.includes(file)) throw new Error(`Registered test is missing: ${file}`);
      if (registered.has(file)) throw new Error(`Test belongs to multiple lanes: ${file}`);
      registered.set(file, name);
    }
  }
  const small = files.filter((file) => !registered.has(file));
  for (const file of small) {
    const source = readSource(file);
    if (
      /-(?:live|browser)\.test\./.test(file) ||
      /^\s*import\b.*?from\s*['"]playwright['"]/m.test(source) ||
      /^\s*(?:(?:it|test|describe)\s*)?\.(?:runIf|skipIf|skip|todo)\s*\(/m.test(source)
    ) {
      throw new Error(`Boundary or conditional test needs an explicit portfolio lane: ${file}`);
    }
  }
  if (!small.length) throw new Error('Small test tier is empty');
  return { small, suites };
}

export function portfolio(root = frontendRoot) {
  return classifyTests(discoverTests(root), boundarySuites, (file) => readFileSync(resolve(root, file), 'utf8'));
}

export function selectedTests(lane, apps = allApps, suite = 'smoke', root = frontendRoot) {
  return testsForLane(portfolio(root), lane, apps, suite);
}

/** Select from one verified discovery snapshot; planning multiple lanes must not reread every source per lane. */
export function testsForLane(catalog, lane, apps = allApps, suite = 'smoke') {
  if (!apps.length || apps.some((app) => !allApps.includes(app)) || !['smoke', 'full'].includes(suite))
    throw new Error('Invalid app or suite selection');
  if (lane === 'small')
    return catalog.small.filter(
      (file) => !file.startsWith('app/') || apps.some((app) => file.startsWith(`app/${app}/`)),
    );
  const entry = catalog.suites[lane];
  if (!entry || entry.tier === 'diagnostic') throw new Error(`Not a required CI lane: ${lane}`);
  if (!entry.apps.some((app) => apps.includes(app))) return [];
  return suite === 'full' && entry.fullFiles ? entry.fullFiles : entry.files;
}
