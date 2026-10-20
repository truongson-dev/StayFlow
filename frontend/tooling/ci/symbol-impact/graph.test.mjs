import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { buildGraph } from './graph.mjs';
import { selectTests } from './select.mjs';

const roots = [];
function fixture(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), 'stayflow-symbol-test-'));
  roots.push(root);
  const sources = {
    'packages/shared/money.ts': 'export function money(n: number) { return n * 2; }',
    'packages/shared/date.ts': 'export function date(n: number) { return n + 1; }',
    'packages/shared/index.ts': "export { money as price } from './money'; export { date } from './date';",
    'app/console/booking.ts':
      "import { price } from '../../packages/shared'; export function booking() { return price(2); }",
    'app/console/booking.test.ts': "import { booking } from './booking'; export const result = () => booking();",
    'app/pwa/calendar.test.ts': "import { date } from '../../packages/shared'; export const result = () => date(2);",
    ...extra,
  };
  for (const [file, source] of Object.entries(sources)) {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  }
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('report-only symbol impact', () => {
  it('crosses renamed barrel exports and stops at consumers, not sibling dependencies', () => {
    const root = fixture();
    const before = buildGraph(root);
    const after = buildGraph(root, {
      'packages/shared/money.ts': 'export function money(n: number) { return n * 3; }',
    });
    const plan = selectTests(before, after, ['packages/shared/money.ts']);
    expect(plan.mode).toBe('symbol');
    expect(plan.selectedTests).toEqual(['app/console/booking.test.ts']);
    expect(plan.paths['app/console/booking.test.ts'][0]).toContain('money.ts#money');
    expect(plan.affectedApps).toEqual(['console']);
  });
  it('uses both graphs when a definition is deleted', () => {
    const root = fixture();
    const before = buildGraph(root);
    const plan = selectTests(before, buildGraph(root, { 'packages/shared/money.ts': '' }), [
      'packages/shared/money.ts',
    ]);
    expect(plan.tracedTests).toContain('app/console/booking.test.ts');
  });
  it('retains E2E files even when there is no source import path', () => {
    const root = fixture({ 'tooling/verification/booking-browser.test.ts': 'export const url = "/booking";' });
    const before = buildGraph(root);
    const plan = selectTests(
      before,
      buildGraph(root, { 'packages/shared/money.ts': 'export function money() { return 3; }' }),
      ['packages/shared/money.ts'],
    );
    expect(plan.selectedTests).toContain('tooling/verification/booking-browser.test.ts');
  });
  it('does not skip module initialization side effects through a barrel', () => {
    const root = fixture({
      'packages/shared/money.ts': 'export function money(n: number) { return n * 2; } console.log("before");',
    });
    const before = buildGraph(root);
    const plan = selectTests(
      before,
      buildGraph(root, {
        'packages/shared/money.ts': 'export function money(n: number) { return n * 2; } console.log("after");',
      }),
      ['packages/shared/money.ts'],
    );
    expect(plan.selectedTests).toContain('app/pwa/calendar.test.ts');
  });
  it('fails broad for unknown dynamic access rather than presenting narrow candidates as safe', () => {
    const root = fixture({ 'app/pwa/dynamic.test.ts': 'const path = "anything"; import(path);' });
    const before = buildGraph(root);
    const plan = selectTests(
      before,
      buildGraph(root, { 'packages/shared/money.ts': 'export const money = () => 3;' }),
      ['packages/shared/money.ts'],
    );
    expect(plan.mode).toBe('full-fallback');
    expect(plan.selectedTests).toContain('app/pwa/calendar.test.ts');
  });
  it('resolves each app tsconfig alias', () => {
    const root = fixture({
      'app/console/tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['./*'] } } }),
      'app/console/booking.test.ts': "import { booking } from '@/booking'; export const result = () => booking();",
    });
    const before = buildGraph(root);
    const plan = selectTests(
      before,
      buildGraph(root, { 'packages/shared/money.ts': 'export const money = () => 3;' }),
      ['packages/shared/money.ts'],
    );
    expect(plan.mode).toBe('symbol');
    expect(plan.selectedTests).toEqual(['app/console/booking.test.ts']);
  });
  it('experimental guard retains independent dynamic consumers and their importers', () => {
    const root = fixture({
      'app/pwa/dynamic.ts': 'export async function load(path: string) { return import(path); }',
      'app/pwa/dynamic.test.ts': "import { load } from './dynamic'; export const result = () => load('x');",
    });
    const before = buildGraph(root);
    const after = buildGraph(root, { 'packages/shared/money.ts': 'export function money() { return 3; }' });
    const plan = selectTests(before, after, ['packages/shared/money.ts'], { uncertainty: 'retain-consumers' });
    expect(plan.mode).toBe('guarded-symbol-experiment');
    expect(plan.retainedUncertainTests).toEqual(['app/pwa/dynamic.test.ts']);
    expect(plan.selectedTests).toEqual(['app/console/booking.test.ts', 'app/pwa/dynamic.test.ts']);
    expect(selectTests(before, after, ['packages/shared/money.ts']).mode).toBe('full-fallback');
  });
  it('does not scope uncertainty without a source owner', () => {
    const root = fixture();
    const before = buildGraph(root);
    const after = buildGraph(root, { 'packages/shared/money.ts': 'export function money() { return 3; }' });
    after.diagnostics.push({ file: 'tsconfig.json', reason: 'invalid-tsconfig' });
    expect(selectTests(before, after, ['packages/shared/money.ts'], { uncertainty: 'retain-consumers' }).mode).toBe(
      'full-fallback',
    );
  });
  it('keeps dynamic namespace and object consumers while resolving named namespace access precisely', () => {
    const root = fixture({
      'app/pwa/dynamic.test.ts':
        "import * as shared from '../../packages/shared'; const key = 'price'; export const result = () => shared[key](2);",
      'app/pwa/named.test.ts':
        "import * as shared from '../../packages/shared'; export const result = () => shared.date(2);",
      'app/pwa/object.test.ts':
        "import { price } from '../../packages/shared'; const actions = { price }; export const result = () => actions['price'](2);",
    });
    const before = buildGraph(root);
    const after = buildGraph(root, { 'packages/shared/money.ts': 'export function money() { return 3; }' });
    const plan = selectTests(before, after, ['packages/shared/money.ts']);
    expect(plan.mode).toBe('symbol');
    expect(plan.tracedTests).toContain('app/pwa/dynamic.test.ts');
    expect(plan.tracedTests).toContain('app/pwa/object.test.ts');
    expect(plan.tracedTests).not.toContain('app/pwa/named.test.ts');
    expect(plan.tracedTests).not.toContain('app/pwa/calendar.test.ts');
  });
  it('recognizes Node builtins without hiding unresolved local imports', () => {
    const root = fixture({ 'tooling/node.test.ts': "import { readFileSync } from 'node:fs'; readFileSync('x');" });
    const before = buildGraph(root);
    expect(before.diagnostics).toEqual([]);
    const after = buildGraph(root, { 'tooling/node.test.ts': "import './missing';" });
    expect(after.diagnostics.some((item) => item.reason === 'unresolved-import:./missing')).toBe(true);
  });
  it('recognizes existing static assets but retains missing-asset and asset-change guards', () => {
    const root = fixture({
      'app/pwa/style.css': '.example { color: red; }',
      'app/pwa/style.test.ts': "import './style.css'; export const result = 1;",
    });
    const before = buildGraph(root);
    expect(before.diagnostics).toEqual([]);
    expect(before.assetImports).toContainEqual(['app/pwa/style.test.ts', 'app/pwa/style.css']);
    const missing = buildGraph(root, { 'app/pwa/style.test.ts': "import './missing.css';" });
    expect(missing.diagnostics.some((item) => item.reason === 'unresolved-import:./missing.css')).toBe(true);
    expect(selectTests(before, before, ['app/pwa/style.css'], { uncertainty: 'retain-consumers' }).mode).toBe(
      'full-fallback',
    );
  });
  it('selects a newly introduced test and expands for an export surface change', () => {
    const root = fixture();
    const before = buildGraph(root);
    const file = 'app/console/new.test.ts';
    const added = buildGraph(root, { [file]: 'export const result = 1;' });
    expect(selectTests(before, added, [file]).selectedTests).toContain(file);
    const changed = buildGraph(root, { 'packages/shared/index.ts': "export { date as price } from './date';" });
    expect(selectTests(before, changed, ['packages/shared/index.ts']).mode).toBe('full-fallback');
  });
  it('terminates circular imports and handles unresolved imports conservatively', () => {
    const root = fixture({
      'packages/shared/cycle.ts': "export { price } from './index';",
      'packages/shared/index.ts':
        "export { money as price } from './money'; export * from './cycle'; export { date } from './date';",
    });
    const before = buildGraph(root);
    const after = buildGraph(root, { 'app/pwa/calendar.test.ts': "import './missing';" });
    expect(selectTests(before, after, ['app/pwa/calendar.test.ts']).mode).toBe('full-fallback');
  });
});
