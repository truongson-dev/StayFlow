import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const extensionRequire = createRequire(resolve(root, 'app/extension/package.json'));
const selectorEntry = extensionRequire.resolve('css-selector-generator');
const selectorRoot = resolve(dirname(selectorEntry), '..');

function selectorSource() {
  const version = JSON.parse(readFileSync(resolve(selectorRoot, 'package.json'), 'utf8')).version;
  if (version !== '3.9.4')
    throw new Error('Review PMS CSS selector adapter before changing css-selector-generator 3.9.4');
  return `const cssSelectorGenerator = (() => { const module = { exports: {} }; const exports = module.exports;\n${readFileSync(selectorEntry, 'utf8')}\nreturn module.exports; })();\n`;
}

/** Build-time only. The extension receives static, local JS, never eval or remote code.
 * This private Playwright boundary is deliberately pinned and covered by a real MV3 test.
 */
export function buildPmsPlaywrightRuntime() {
  const playwrightRequire = createRequire(require.resolve('playwright'));
  const packagePath = playwrightRequire.resolve('playwright-core/package.json');
  const version = JSON.parse(readFileSync(packagePath, 'utf8')).version;
  if (version !== '1.63.0') throw new Error('Review PMS snapshot/ref adapter before changing Playwright 1.63.0');
  const bundle = readFileSync(resolve(dirname(packagePath), 'lib/coreBundle.js'), 'utf8');
  const marker = '// packages/playwright-core/src/generated/injectedScriptSource.ts';
  const offset = bundle.indexOf(marker);
  const assignment = offset >= 0 && bundle.slice(offset).match(/source\d* = ('(?:[^'\\]|\\.)*');/);
  if (!assignment) throw new Error('Playwright injected source layout changed');
  const source = runInNewContext(assignment[1], Object.create(null), { timeout: 1000 });
  if (typeof source !== 'string' || !source.includes('ariaSnapshotJSON(node, options)')) {
    throw new Error('Playwright ARIA JSON/ref implementation unavailable');
  }
  const bridge = readFileSync(
    resolve(root, 'app/extension/src/shared/platform/pms-navigation/playwright-runtime.js'),
    'utf8',
  );
  return (
    `/* Playwright ${version}; Apache-2.0; see pms-playwright-LICENSE.txt. */\n` +
    '/* css-selector-generator 3.9.4; MIT; see pms-selector-generator-LICENSE.txt. */\n' +
    `(() => { if (globalThis.__diroomPmsNavigationV1) return; const module = { exports: {} };\n` +
    source +
    '\n' +
    selectorSource() +
    readFileSync(resolve(root, 'app/extension/src/shared/platform/pms-navigation/selector-runtime.js'), 'utf8').replace(
      'export default ',
      'const pmsCssSelectors = ',
    ) +
    '\n' +
    bridge +
    '\n})();\n'
  );
}

export function pmsPlaywrightAssets() {
  const playwrightRequire = createRequire(require.resolve('playwright'));
  return [
    { relativeDest: 'pms-playwright-runtime.js', contents: buildPmsPlaywrightRuntime() },
    {
      relativeDest: 'pms-selector-generator-LICENSE.txt',
      contents: readFileSync(resolve(selectorRoot, 'LICENSE'), 'utf8'),
    },
    {
      relativeDest: 'pms-playwright-LICENSE.txt',
      contents: readFileSync(
        resolve(dirname(playwrightRequire.resolve('playwright-core/package.json')), 'LICENSE'),
        'utf8',
      ),
    },
  ];
}
