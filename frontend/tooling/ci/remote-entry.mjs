// Same CI entrypoints and gates, executed in a leased test-server container.
import { mkdir, writeFile } from 'node:fs/promises';
import { run, handleSignals, stopAll } from './processes.mjs';
handleSignals();
await mkdir('test-results/ci', { recursive: true });
const lane = process.argv[2];
if (!['checks', 'e2e'].includes(lane)) throw new Error('Invalid remote frontend lane');
const results = {};
async function check(name, args) {
  const start = Date.now();
  const code = await run('node', args);
  results[name] = { outcome: code === 0 ? 'success' : 'failure', seconds: (Date.now() - start) / 1000 };
  console.info(`remote ${name}: exit=${code}, ${results[name].seconds}s`);
  return code;
}
try {
  if (await check('install', ['tooling/ci/check.mjs', 'install'])) process.exitCode = 1;
  else if (lane === 'checks') {
    for (const name of ['format', 'quality', 'types', 'portfolio', 'unit', 'dependencies'])
      if (await check(name, ['tooling/ci/check.mjs', name])) process.exitCode = 1;
  } else process.exitCode = await check('e2e', ['tooling/ci/e2e.mjs']);
} finally {
  await stopAll();
  await writeFile('test-results/ci/remote-stages.json', JSON.stringify(results, null, 2));
}
