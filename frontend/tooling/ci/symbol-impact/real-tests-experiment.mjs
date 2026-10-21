// Exercise real selected unit tests with a Vite transform overlay, never editing app files.
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const output = resolve(root, '../artifacts/ci-optimization/symbol-impact');
const report = JSON.parse(readFileSync(resolve(output, 'real-repo.json'), 'utf8'));
const all = [...new Set(Object.values(report.plans).flatMap((plan) => plan.tracedTests))].sort();
if (
  all.length > 12 ||
  all.some((file) => file.includes('tooling/verification') || /-(?:live|browser)\.test\./.test(file))
)
  throw new Error('Refusing to expand the bounded unit experiment');
const config = resolve(output, 'overlay.config.mjs');
const result = {
  scope: 'real unit tests; control is the union of both candidate sets, not the full suite',
  controlFiles: all,
  cases: [],
};
function run(files, label, mutation = null) {
  const replacement = mutation ? { file: resolve(root, mutation.file), from: mutation.from, to: mutation.to } : null;
  writeFileSync(
    config,
    `const mutation=${JSON.stringify(replacement)};
export default {plugins:[{name:'experiment-overlay',enforce:'pre',transform(code,id){
if(mutation && id.split('?')[0]===mutation.file){
if(!code.includes(mutation.from)) throw new Error('Mutation missing');
return {code:code.replace(mutation.from,mutation.to),map:null};}}}],test:{environment:'node',maxWorkers:2}};`,
  );
  const started = performance.now();
  const child = spawnSync(
    process.execPath,
    [resolve(root, 'node_modules/vitest/vitest.mjs'), 'run', '--config', config, '--reporter=json', ...files],
    { cwd: root, timeout: 20000, encoding: 'utf8' },
  );
  if (child.error) throw child.error;
  const data = JSON.parse(child.stdout);
  writeFileSync(resolve(output, `${label}.json`), child.stdout);
  return {
    seconds: (performance.now() - started) / 1000,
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
  result.baseline = run(all, 'real-baseline');
  if (result.baseline.exit) throw new Error('Control baseline must pass');
  for (const mutation of [
    { name: 'money', file: 'packages/shared/lib/money.ts', from: 'return negative ? -value : value;', to: 'return 0;' },
    {
      name: 'phone',
      file: 'packages/shared/lib/phone.ts',
      from: 'const trimmed = text.trim();',
      to: 'const trimmed = "broken";',
    },
  ]) {
    const files = report.plans[mutation.file].tracedTests;
    const selected = run(files, `real-${mutation.name}-selected`, mutation);
    const control = run(all, `real-${mutation.name}-control`, mutation);
    result.cases.push({
      name: mutation.name,
      selectedFiles: files,
      selected,
      control,
      missedFailures: control.failingTests.filter((test) => !selected.failingTests.includes(test)),
    });
  }
} finally {
  rmSync(config, { force: true });
  writeFileSync(resolve(output, 'real-tests-report.json'), JSON.stringify(result, null, 2));
}
console.info(JSON.stringify(result, null, 2));
if (result.cases.some((c) => !c.control.failed || c.missedFailures.length)) process.exitCode = 1;
