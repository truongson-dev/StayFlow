"""Check concurrency dependencies without starting browsers or devices."""
import subprocess
import unittest
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[3]


class PipelineTest(unittest.TestCase):
    def test_parallel_dependencies_and_failure(self):
        script = r"""
import assert from 'node:assert/strict';
import { runPipeline } from './tooling/ci/e2e-pipeline.mjs';
const tick = () => new Promise(resolve => setImmediate(resolve));
for (const failure of [null, 'backend', 'build-mobile', 'build-pwa', 'waydroid']) {
  const started = new Map();
  let built;
  let finished = false;
  const pipeline = runPipeline({
    apps: ['pwa', 'mobile'], serviceLanes: ['service-core'],
    execute(name, ready = true) {
      assert(!started.has(name), `duplicate ${name}`);
      if (!ready) { started.set(name, null); return Promise.resolve(1); }
      return new Promise(resolve => started.set(name, () => resolve(name === failure ? 1 : 0)));
    },
    setBuiltApps(value) { built = value; },
  }).then(() => { finished = true; });
  assert(!started.has('waydroid'));
  started.get('build-mobile')();
  await tick();
  assert(!started.has('waydroid'), 'must wait for backend');
  started.get('backend')();
  await tick();
  assert(started.has('waydroid'), 'native starts before browser builds finish');
  assert(!started.has('suites'));
  assert(!started.has('component-ui'), 'UI deadlines must not overlap compilation');
  started.get('build-pwa')();
  await tick();
  assert(started.has('component-ui'));
  assert(!started.has('suites'), 'browser suites must wait for the UI preview');
  started.get('component-ui')();
  if (failure !== 'backend') started.get('service-core')();
  await tick();
  assert(started.has('suites'));
  assert.deepEqual(built, ['pwa', 'mobile'].filter(app => `build-${app}` !== failure));
  started.get('suites')();
  await tick();
  if (started.get('waydroid')) {
    assert(!finished, 'cleanup must wait for native');
    started.get('waydroid')();
  }
  await pipeline;
}
// Independent service fixtures must not delay ready browser work or get cleaned up early.
{
  const active = new Map();
  let finished = false;
  const pipeline = runPipeline({apps: ['console', 'pwa', 'extension'], serviceLanes: ['a', 'b', 'c'],
    buildConcurrency: 3, serviceConcurrency: 3, nativeEnabled: false,
    execute(name) { return new Promise(resolve => active.set(name, resolve)); }, setBuiltApps() {},
  }).then(() => { finished = true; });
  assert(!active.has('component-ui'), 'UI deadlines must not overlap compilation');
  for (const name of ['build-console', 'build-pwa', 'build-extension', 'backend']) active.get(name)(0);
  await tick();
  active.get('component-ui')(0);
  await tick();
  assert(active.has('a') && active.has('b') && active.has('c'));
  assert(active.has('suites'), 'browser must not wait for independent service fixtures');
  active.get('suites')(0);
  await tick();
  assert(!finished, 'cleanup must wait for all service fixtures');
  for (const name of ['a', 'b', 'c']) active.get(name)(0);
  await pipeline;
}
const names = [];
// A single builder must start the native critical path even when mobile is last.
{
  const started = [];
  const apps = ['console', 'pwa', 'mobile'];
  await runPipeline({apps, serviceLanes: [], buildConcurrency: 1,
    execute: async name => { started.push(name); return 0; }, setBuiltApps() {}});
  assert.equal(started.find(name => name.startsWith('build-')), 'build-mobile');
  assert.deepEqual(apps, ['console', 'pwa', 'mobile'], 'caller selection must remain unchanged');
  assert.equal(started.filter(name => name === 'waydroid').length, 1);
}
await runPipeline({apps: ['console'], serviceLanes: [],
  execute: async name => { names.push(name); return 0; }, setBuiltApps() {}});
assert(!names.includes('backend'));
assert(!names.includes('waydroid'));
assert(names.includes('suites'));
"""
        subprocess.run(['node', '--input-type=module', '-e', script], cwd=FRONTEND, check=True)
