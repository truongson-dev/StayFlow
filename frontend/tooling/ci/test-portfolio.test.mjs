import { afterEach, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyTests, portfolio, selectedTests } from './test-portfolio.mjs';
import { validateReport } from './test-report.mjs';

const temporary = [];
afterEach(() => temporary.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));

it('includes a new small test without changing a manifest', () => {
  expect(classifyTests(['new.test.ts'], {}, () => '').small).toEqual(['new.test.ts']);
});

it('rejects an unregistered browser or conditional test including mjs files', () => {
  for (const [path, source] of [
    ['new-browser.test.mjs', ''],
    ['new.test.ts', "import { chromium } from 'playwright';"],
    ['new.test.ts', "it.runIf(process.env.LIVE)('case', () => {});"],
  ])
    expect(() => classifyTests([path], {}, () => source)).toThrow('explicit portfolio lane');
});

it('rejects deleted and multiply registered boundary tests', () => {
  const suites = { api: { files: ['api.test.ts'] } };
  expect(() => classifyTests(['small.test.ts'], suites, () => '')).toThrow('missing');
  expect(() => classifyTests(['small.test.ts', 'api.test.ts'], { ...suites, duplicate: suites.api }, () => '')).toThrow(
    'multiple lanes',
  );
});

it('assigns every real file once and keeps the browser out of the service tier', () => {
  const catalog = portfolio();
  expect(catalog.small.length).toBeGreaterThan(0);
  expect(selectedTests('service-core')).not.toEqual([]);
  expect(selectedTests('service-core').every((file) => !file.includes('browser'))).toBe(true);
  expect(selectedTests('service-mobile', ['pwa'])).toEqual([]);
  expect(selectedTests('journey-pwa', ['pwa'], 'full')).not.toEqual(selectedTests('journey-pwa', ['pwa'], 'smoke'));
  expect(() => selectedTests('development-pwa')).toThrow('Not a required CI lane');
});

function report(changes = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'stayflow-ci-report-'));
  temporary.push(directory);
  const path = join(directory, 'report.json');
  writeFileSync(
    path,
    JSON.stringify({
      success: true,
      testResults: [{ name: 'selected.test.ts', status: 'passed', assertionResults: [{ status: 'passed' }] }],
      ...changes,
    }),
  );
  return path;
}

it('fails missing or extra test coverage even when the executed assertions pass', () => {
  expect(validateReport(report(), ['selected.test.ts'])).toBe(1);
  for (const selection of [[], ['missing.test.ts'], ['selected.test.ts', 'missing.test.ts']])
    expect(() => validateReport(report(), selection)).toThrow('selected portfolio');
});

it('rejects false green reports with skipped tests, empty files or failed suites', () => {
  for (const status of ['failed', 'pending', 'skipped', 'todo']) {
    const path = report({
      testResults: [{ name: 'selected.test.ts', status: 'passed', assertionResults: [{ status }] }],
    });
    expect(() => validateReport(path)).toThrow();
  }
  expect(() => validateReport(report({ success: false }))).toThrow();
  expect(() => validateReport(report({ testResults: [] }))).toThrow();
  expect(() =>
    validateReport(
      report({
        testResults: [{ name: 'selected.test.ts', status: 'failed', assertionResults: [{ status: 'passed' }] }],
      }),
    ),
  ).toThrow();
});

it('requires the mobile component lane and rejects reports that omit one of its files', () => {
  const files = selectedTests('component-mobile', ['mobile']);
  expect(files).toEqual([
    'tooling/verification/mobile-chat-browser.test.mjs',
    'tooling/verification/mobile-channel-access-browser.test.mjs',
    'tooling/verification/mobile-resume-browser.test.mjs',
  ]);
  expect(selectedTests('component-mobile', ['extension', 'pwa'])).toEqual([]);
  for (const file of files) expect(portfolio().small).not.toContain(file);
  const passed = (name) => ({ name, status: 'passed', assertionResults: [{ status: 'passed' }] });
  expect(() => validateReport(report({ testResults: [passed(files[0])] }), files)).toThrow('selected portfolio');
  expect(validateReport(report({ testResults: files.map(passed) }), files)).toBe(3);
});
