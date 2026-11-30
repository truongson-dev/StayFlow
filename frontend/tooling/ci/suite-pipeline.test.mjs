import { describe, expect, it } from 'vitest';
import { runBrowserSuites } from './suite-pipeline.mjs';

describe('global browser process budget', () => {
  it('finishes route hosts first and gives components and journeys to one bounded scheduler', async () => {
    const calls = [];
    let routes = 0;
    const results = await runBrowserSuites({
      apps: ['console', 'extension', 'pwa', 'mobile'],
      enabled: () => true,
      run: async (_program, args) => {
        calls.push(args);
        if (args[0] === 'tooling/ci/routes.mjs') {
          routes++;
          await new Promise((resolve) => setTimeout(resolve, 2));
          routes--;
          return args[1] === 'console' ? 1 : 0;
        }
        expect(routes).toBe(0);
        return 0;
      },
    });
    const workers = calls.filter(([script]) => script === 'tooling/ci/browser-shards.mjs');
    expect(workers).toHaveLength(1);
    expect(workers[0].slice(1).sort()).toEqual([
      'component-console',
      'component-extension',
      'component-mobile',
      'component-pwa',
      'journey-console',
      'journey-extension',
      'journey-pwa',
    ]);
    expect(calls.some(([script]) => script === 'tooling/ci/run-tests.mjs')).toBe(false);
    expect(results['routes-console'].code).toBe(1);
    expect(results.browser.code).toBe(0);
    expect(results.mobile.code).toBe(0);
  });
  it('preserves affected scope and propagates a failed browser group without suppressing native diagnostics', async () => {
    const calls = [];
    const results = await runBrowserSuites({
      apps: ['extension', 'mobile'],
      enabled: (lane) => lane === 'journey-extension',
      run: async (_program, args) => {
        calls.push(args);
        return args[0] === 'tooling/ci/browser-shards.mjs' ? 1 : 0;
      },
    });
    expect(calls).toEqual([
      ['tooling/ci/browser-shards.mjs', 'journey-extension'],
      ['tooling/ci/mobile.mjs', 'test'],
    ]);
    expect(results.browser.code).toBe(1);
    expect(results.mobile.code).toBe(0);
  });
});

it('selects the required mobile browser lane alongside native diagnostics', async () => {
  const calls = [];
  const result = await runBrowserSuites({
    apps: ['mobile'],
    enabled: () => true,
    run: async (_program, args) => {
      calls.push(args);
      return args[0].includes('browser-shards') ? 1 : 0;
    },
  });
  expect(calls).toEqual([
    ['tooling/ci/browser-shards.mjs', 'component-mobile'],
    ['tooling/ci/mobile.mjs', 'test'],
  ]);
  expect(result.browser.code).toBe(1);
});
