import { performance } from 'node:perf_hooks';
// Bounded local experiment. No app build, browser launch, CI mutation or source edits.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGraph } from './graph.mjs';
import { selectTests } from './select.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const output = resolve(root, '../artifacts/ci-optimization/symbol-impact');
mkdirSync(output, { recursive: true });
const begin = performance.now();
const before = buildGraph(root);
console.info('Baseline graph:', JSON.stringify(before.metrics));
const money = 'packages/shared/lib/money.ts';
const phone = 'packages/shared/lib/phone.ts';
// These independent body mutations introduce no new import edges.
const overrides = {
  [money]: readFileSync(resolve(root, money), 'utf8').replace('return negative ? -value : value;', 'return 0;'),
  [phone]: readFileSync(resolve(root, phone), 'utf8').replace(
    'const trimmed = text.trim();',
    'const trimmed = "broken";',
  ),
};
const after = buildGraph(root, overrides);
const plans = Object.fromEntries([money, phone].map((file) => [file, selectTests(before, after, [file])]));
const guardedPlans = Object.fromEntries(
  [money, phone].map((file) => [file, selectTests(before, after, [file], { uncertainty: 'retain-consumers' })]),
);
const diagnosticCounts = {};
for (const item of after.diagnostics) {
  const key = item.reason.split(':')[0];
  diagnosticCounts[key] = (diagnosticCounts[key] ?? 0) + 1;
}
const report = {
  baseline: before.metrics,
  modified: after.metrics,
  plans,
  guardedPlans,
  diagnosticCounts,
  assetImports: after.assetImports,
  diagnostics: after.diagnostics,
  elapsedSeconds: (performance.now() - begin) / 1000,
  peakRssMiB: process.resourceUsage().maxRSS / 1024,
};
writeFileSync(resolve(output, 'real-repo.json'), JSON.stringify(report, null, 2));
writeFileSync(
  resolve(output, 'graph.json'),
  JSON.stringify({
    nodes: Object.fromEntries(Object.entries(after.nodes).map(([id, { file, kind }]) => [id, { file, kind }])),
    edges: after.edges,
    imports: after.imports,
    assetImports: after.assetImports,
  }),
);
console.info(
  JSON.stringify(
    {
      elapsedSeconds: report.elapsedSeconds,
      peakRssMiB: report.peakRssMiB,
      diagnosticCounts,
      cases: Object.fromEntries(
        Object.entries(plans).map(([file, plan]) => [
          file,
          {
            mode: plan.mode,
            candidates: plan.tracedTests.length,
            selected: plan.selectedTests.length,
            apps: plan.affectedApps,
            traceSeconds: plan.metrics.seconds,
          },
        ]),
      ),
    },
    null,
    2,
  ),
);
