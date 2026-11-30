// Isolated server experiment only. Never changes the CI portfolio or application files.
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync, openSync, closeSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectedTests } from '../test-portfolio.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const output = resolve(root, '../artifacts/ci-optimization/symbol-impact');
const graph = JSON.parse(readFileSync(resolve(output, 'real-repo.json'), 'utf8'));
const full = selectedTests('small');
const config = fileURLToPath(new URL('./.experiment-overlay.config.mjs', import.meta.url));
const result = {
  scope: 'Full existing small/unit portfolio versus experimental guarded selection; no browser/native/CI',
  fullFiles: full.length,
  graphSeconds: graph.elapsedSeconds,
  cases: [],
};
function run(files, label, mutation = null) {
  if (!files.length) throw new Error('Refusing empty test selection');
  const replacement = mutation ? { ...mutation, file: resolve(root, mutation.file) } : null;
  writeFileSync(
    config,
    `import { mergeConfig } from 'vitest/config';
import original from '../../../vitest.config.ts';
const mutation = ${JSON.stringify(replacement)};
export default mergeConfig(original, { plugins: [{ name: 'isolated-mutation', enforce: 'pre',
transform(code, id) { if (mutation && id.split('?')[0] === mutation.file) {
if (!code.includes(mutation.from)) throw new Error('Mutation target missing');
return {code: code.replace(mutation.from, mutation.to), map: null};
}} }] });`,
  );
  const reportPath = resolve(output, `${label}.json`);
  rmSync(reportPath, { force: true });
  const log = openSync(resolve(output, `${label}.log`), 'w');
  const started = performance.now();
  let child;
  try {
    child = spawnSync(
      process.execPath,
      [
        resolve(root, 'node_modules/vitest/vitest.mjs'),
        'run',
        '--config',
        config,
        '--reporter=json',
        `--outputFile=${reportPath}`,
        ...files,
      ],
      { cwd: root, timeout: 180000, env: { ...process.env, CI: 'true' }, stdio: ['ignore', log, log] },
    );
  } finally {
    closeSync(log);
  }
  if (child.error || child.signal) throw child.error ?? new Error(`Test process signal: ${child.signal}`);
  const data = JSON.parse(readFileSync(reportPath, 'utf8'));
  const executed = data.testResults.map((suite) => relative(root, suite.name)).sort();
  if (JSON.stringify(executed) !== JSON.stringify([...files].sort())) throw new Error('Test inventory mismatch');
  const assertions = data.testResults.flatMap((suite) => suite.assertionResults);
  if (assertions.some((test) => !['passed', 'failed'].includes(test.status))) throw new Error('Skipped tests');
  if (data.testResults.some((suite) => !suite.assertionResults.length)) throw new Error('Suite load failure');
  const measured = {
    seconds: (performance.now() - started) / 1000,
    exit: child.status,
    files: executed.length,
    passed: data.numPassedTests,
    failed: data.numFailedTests,
    failingTests: data.testResults.flatMap((suite) =>
      suite.assertionResults
        .filter((test) => test.status === 'failed')
        .map((test) => `${relative(root, suite.name)}:${test.fullName}`),
    ),
  };
  console.info(JSON.stringify({ label, ...measured }));
  return measured;
}
try {
  result.baseline = run(full, 'full-baseline');
  if (result.baseline.exit) throw new Error('Baseline must pass');
  for (const mutation of [
    { name: 'money', file: 'packages/shared/lib/money.ts', from: 'return negative ? -value : value;', to: 'return 0;' },
    {
      name: 'phone',
      file: 'packages/shared/lib/phone.ts',
      from: 'const trimmed = text.trim();',
      to: 'const trimmed = "broken";',
    },
  ]) {
    const plan = graph.guardedPlans[mutation.file];
    const files = full.filter((file) => plan.selectedTests.includes(file));
    const selectedBaseline = run(files, `guarded-${mutation.name}-baseline`);
    if (selectedBaseline.exit) throw new Error('Selected baseline must pass');
    const selected = run(files, `guarded-${mutation.name}-mutant`, mutation);
    const control = run(full, `full-${mutation.name}-mutant`, mutation);
    const missedFailures = control.failingTests.filter((test) => !selected.failingTests.includes(test));
    result.cases.push({
      name: mutation.name,
      mode: plan.mode,
      selectedFiles: files,
      selectedBaseline,
      selected,
      control,
      missedFailures,
      selectionWithGraphSeconds: graph.elapsedSeconds + selectedBaseline.seconds,
    });
    writeFileSync(resolve(output, 'full-unit-report.json'), JSON.stringify(result, null, 2));
    if (!control.failed || !selected.failed || missedFailures.length) throw new Error('Mutation selection mismatch');
  }
  result.complete = true;
} finally {
  rmSync(config, { force: true });
  writeFileSync(resolve(output, 'full-unit-report.json'), JSON.stringify(result, null, 2));
}
