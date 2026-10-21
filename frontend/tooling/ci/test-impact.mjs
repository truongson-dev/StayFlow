// The PR planner narrows boundary tests only. Missing metadata and non-PR runs remain broad.
import { allApps, boundarySuites, portfolio, testsForLane } from './test-portfolio.mjs';

export function readImpactSelection(env = process.env, apps = allApps) {
  if (
    !env.FE_TEST_SELECTION ||
    env.MODE !== 'check' ||
    env.SUITE !== 'smoke' ||
    (env.FE_EVENT_NAME ?? env.GITHUB_EVENT_NAME) !== 'pull_request'
  )
    return null;
  const selection = JSON.parse(env.FE_TEST_SELECTION);
  if (selection?.version !== 1 || !['full', 'impact'].includes(selection.mode))
    throw new Error('Invalid test selection version/mode');
  if (selection.mode === 'full') return null;
  if (
    !Array.isArray(selection.apps) ||
    !selection.apps.length ||
    new Set(selection.apps).size !== selection.apps.length ||
    selection.apps.some((app) => !allApps.includes(app)) ||
    JSON.stringify([...selection.apps].sort()) !== JSON.stringify([...apps].sort())
  )
    throw new Error('Test selection apps do not match planned apps');
  if (
    !selection.lanes ||
    typeof selection.lanes !== 'object' ||
    Array.isArray(selection.lanes) ||
    selection.lanes.small !== null ||
    typeof selection.native !== 'boolean' ||
    (selection.native && !apps.includes('mobile'))
  )
    throw new Error('Invalid test selection lanes/native');
  const catalog = portfolio();
  for (const [lane, files] of Object.entries(selection.lanes)) {
    const available = testsForLane(catalog, lane, apps, env.SUITE);
    if (lane === 'small') continue;
    if (!available.length) throw new Error(`Selected lane has no applicable tests: ${lane}`);
    if (
      files !== null &&
      (!Array.isArray(files) ||
        !files.length ||
        new Set(files).size !== files.length ||
        files.some((file) => !available.includes(file)))
    )
      throw new Error(`Invalid files in selected lane: ${lane}`);
  }
  return selection;
}

export function runtimeTests(lane, apps = allApps, suite = 'smoke', selection = null, catalog = portfolio()) {
  const available = testsForLane(catalog, lane, apps, suite);
  if (!selection || lane === 'small') return available;
  if (!Object.hasOwn(selection.lanes, lane)) return [];
  return selection.lanes[lane] === null ? available : selection.lanes[lane];
}

export function runtimePlan(apps, suite = 'smoke', selection = null) {
  const catalog = portfolio();
  const lanes = Object.fromEntries(
    Object.keys(boundarySuites)
      .filter((lane) => boundarySuites[lane].tier !== 'diagnostic')
      .map((lane) => [lane, runtimeTests(lane, apps, suite, selection, catalog)])
      .filter(([, files]) => files.length),
  );
  const native = apps.includes('mobile') && (!selection || selection.native);
  return {
    mode: selection ? 'impact' : 'full',
    apps,
    sourceSha: selection?.sourceSha ?? null,
    baseSha: selection?.baseSha ?? null,
    reasons: selection?.reasons ?? [],
    lanes,
    native,
    serviceLanes: Object.keys(lanes).filter((lane) => boundarySuites[lane].tier === 'service'),
    componentUi: Object.hasOwn(lanes, 'component-ui'),
    journeyBackend: Object.keys(lanes).some((lane) => boundarySuites[lane].tier === 'journey'),
  };
}
