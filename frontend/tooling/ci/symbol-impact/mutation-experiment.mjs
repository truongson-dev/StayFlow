// Run only a tiny isolated test portfolio, including real shared-library tests.
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGraph } from './graph.mjs';
import { selectTests } from './select.mjs';

const frontend = fileURLToPath(new URL('../../..', import.meta.url));
const output = resolve(frontend, '../artifacts/ci-optimization/symbol-impact');
const root = mkdtempSync(resolve(tmpdir(), 'stayflow-impact-mutation-'));
const result = { scope: 'isolated: two real shared tests + two explicit synthetic consumers', cases: [] };
function write(file, text) {
  writeFileSync(resolve(root, file), text);
}
function run(files, label) {
  const start = performance.now();
  const child = spawnSync(
    process.execPath,
    [
      resolve(frontend, 'node_modules/vitest/vitest.mjs'),
      'run',
      '--root',
      root,
      '--config',
      resolve(root, 'vitest.config.mjs'),
      '--reporter=json',
      ...files,
    ],
    { cwd: root, encoding: 'utf8', timeout: 15000 },
  );
  if (child.error) throw child.error;
  const data = JSON.parse(child.stdout);
  writeFileSync(resolve(output, `${label}.json`), child.stdout);
  return {
    seconds: (performance.now() - start) / 1000,
    exit: child.status,
    passed: data.numPassedTests,
    failed: data.numFailedTests,
    failingTests: data.testResults.flatMap((suite) =>
      suite.assertionResults
        .filter((t) => t.status === 'failed')
        .map((t) => `${suite.name.replace(root + '/', '')}:${t.fullName}`),
    ),
  };
}
try {
  mkdirSync(output, { recursive: true });
  mkdirSync(resolve(root, 'packages'), { recursive: true });
  mkdirSync(resolve(root, 'app/consumer'), { recursive: true });
  cpSync(resolve(frontend, 'packages/shared/lib'), resolve(root, 'packages/lib'), { recursive: true });
  // Keep exactly two real test files; no unrelated suite is executed.
  for (const file of ['business-date', 'abort-operation', 'country', 'person-name', 'proof-workflow'])
    rmSync(resolve(root, `packages/lib/${file}.test.ts`), { force: true });
  symlinkSync(resolve(frontend, 'node_modules'), resolve(root, 'node_modules'), 'dir');
  write('vitest.config.mjs', "export default {test:{include:['**/*.test.ts'],maxWorkers:1}};");
  write(
    'app/consumer/booking.ts',
    "import {parseMoney} from '../../packages/lib/index'; export function booking(){return parseMoney('2.000');}",
  );
  write(
    'app/consumer/booking.test.ts',
    "import {it,expect} from 'vitest'; import {booking} from './booking'; it('booking uses shared money',()=>expect(booking()).toBe(2000));",
  );
  write(
    'app/consumer/contact.test.ts',
    "import {it,expect} from 'vitest'; import {formatPhone} from '../../packages/lib/index'; it('contact uses shared phone',()=>expect(formatPhone('0905123456')).toBe('0905 123 456'));",
  );
  const all = [
    'packages/lib/money.test.ts',
    'packages/lib/phone.test.ts',
    'app/consumer/booking.test.ts',
    'app/consumer/contact.test.ts',
  ];
  result.baseline = run(all, 'baseline');
  const before = buildGraph(root);
  for (const [name, file, from, to] of [
    ['money', 'packages/lib/money.ts', 'return negative ? -value : value;', 'return 0;'],
    ['phone', 'packages/lib/phone.ts', 'const trimmed = text.trim();', 'const trimmed = "broken";'],
  ]) {
    const original = readFileSync(resolve(root, file), 'utf8');
    const mutated = original.replace(from, to);
    if (mutated === original) throw new Error('Mutation did not apply');
    const plan = selectTests(before, buildGraph(root, { [file]: mutated }), [file]);
    write(file, mutated);
    try {
      const selected = run(plan.tracedTests, `${name}-selected`);
      const control = run(all, `${name}-control`);
      result.cases.push({
        name,
        mode: plan.mode,
        tracedTests: plan.tracedTests,
        safeSelectedTests: plan.selectedTests,
        paths: plan.paths,
        selected,
        control,
        missedFailures: control.failingTests.filter((test) => !selected.failingTests.includes(test)),
      });
    } finally {
      write(file, original);
    }
  }
} finally {
  result.peakRssMiB = process.resourceUsage().maxRSS / 1024;
  result.note = 'Peak RSS is the analyzer parent only; child test processes are excluded.';
  writeFileSync(resolve(output, 'mutation-report.json'), JSON.stringify(result, null, 2));
  rmSync(root, { recursive: true, force: true });
}
console.info(JSON.stringify(result, null, 2));
if (result.baseline.failed || result.cases.some((c) => !c.control.failed || c.missedFailures.length))
  process.exitCode = 1;
