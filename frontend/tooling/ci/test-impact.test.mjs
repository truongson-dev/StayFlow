import { expect, it } from 'vitest';
import { readImpactSelection, runtimePlan, runtimeTests } from './test-impact.mjs';
import { selectedTests } from './test-portfolio.mjs';
import { runPipeline } from './e2e-pipeline.mjs';

const apps = ['pwa'];
const file = 'tooling/verification/citizen-camera-browser.test.mjs';
function env(change = {}, context = {}) {
  return {
    MODE: 'check',
    SUITE: 'smoke',
    FE_EVENT_NAME: 'pull_request',
    FE_TEST_SELECTION: JSON.stringify({
      version: 1,
      mode: 'impact',
      apps,
      lanes: { small: null, 'component-pwa': [file] },
      native: false,
      ...change,
    }),
    ...context,
  };
}
it('executes exactly the planned camera file without backend, shared preview or unrelated journeys', () => {
  const selection = readImpactSelection(env(), apps);
  expect(runtimeTests('component-pwa', apps, 'smoke', selection)).toEqual([file]);
  expect(runtimeTests('journey-pwa', apps, 'smoke', selection)).toEqual([]);
  expect(runtimeTests('small', apps, 'smoke', selection)).toEqual(selectedTests('small', apps));
  expect(runtimePlan(apps, 'smoke', selection)).toMatchObject({
    serviceLanes: [],
    componentUi: false,
    native: false,
    journeyBackend: false,
    lanes: { 'component-pwa': [file] },
  });
});
it('release, manual, publish and absent metadata retain the full portfolio', () => {
  for (const context of [
    { FE_EVENT_NAME: 'workflow_dispatch' },
    { FE_EVENT_NAME: 'push' },
    { SUITE: 'full' },
    { MODE: 'publish' },
    { FE_TEST_SELECTION: '' },
  ]) {
    expect(readImpactSelection(env({}, context), apps)).toBeNull();
  }
  expect(
    readImpactSelection(env({}, { FE_EVENT_NAME: 'workflow_dispatch', FE_TEST_SELECTION: 'invalid' }), apps),
  ).toBeNull();
  expect(readImpactSelection(env({ mode: 'full' }), apps)).toBeNull();
  expect(runtimePlan(apps).journeyBackend).toBe(true);
});
it('rejects stale/missing files, diagnostic lanes, duplicate entries and scope mismatches', () => {
  for (const change of [
    { version: 2 },
    { apps: ['console'] },
    { native: true },
    { lanes: { 'component-pwa': [file] } },
    { lanes: { small: null, 'component-pwa': [] } },
    { lanes: { small: null, 'component-pwa': [file, file] } },
    { lanes: { small: null, 'component-pwa': ['tooling/verification/new-browser.test.mjs'] } },
    { lanes: { small: null, 'development-pwa': null } },
    { lanes: { small: null, 'service-mobile': null } },
  ])
    expect(() => readImpactSelection(env(change), apps)).toThrow();
});
it('still builds and runs route/bundle suites when no expensive lane is selected', async () => {
  const calls = [];
  await runPipeline({
    apps: ['pwa', 'mobile'],
    serviceLanes: [],
    componentUi: false,
    nativeEnabled: false,
    journeyBackend: false,
    execute: async (name) => {
      calls.push(name);
      return 0;
    },
    setBuiltApps() {},
  });
  expect(calls.sort()).toEqual(['build-mobile', 'build-pwa', 'suites']);
});
it('prepares a backend for a selected journey even without any service lane', async () => {
  const calls = [];
  await runPipeline({
    apps,
    serviceLanes: [],
    componentUi: false,
    nativeEnabled: false,
    journeyBackend: true,
    execute: async (name) => {
      calls.push(name);
      return 0;
    },
    setBuiltApps() {},
  });
  expect(calls).toContain('backend');
  expect(calls.indexOf('backend')).toBeLessThan(calls.indexOf('suites'));
});

it('full-suite fallback executes release-only PWA coverage rather than the smoke journey', () => {
  const selection = readImpactSelection(env({ mode: 'full' }, { SUITE: 'full' }), apps);
  expect(runtimeTests('journey-pwa', apps, 'full', selection)).toEqual(['tooling/verification/pwa-live.test.ts']);
});
