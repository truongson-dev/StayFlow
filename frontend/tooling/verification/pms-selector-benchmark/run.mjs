/* global window, document, Node, performance */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { fixtures, mutations } from './fixtures.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const artifacts = resolve(root, 'artifacts/pms-selector-benchmark');
const repetitions = 3;
const libraryFiles = {
  finder: resolve(artifacts, 'node_modules/@medv/finder/finder.js'),
  css: resolve(artifacts, 'node_modules/css-selector-generator/build/index.js'),
};
const finderSource = await readFile(libraryFiles.finder, 'utf8');
const cssSource = await readFile(libraryFiles.css, 'utf8');
// Adapt ESM exports only for injection into the test browser; no algorithm edits.
const injection = `(function(){${finderSource.replace(/^export /gmu, '')}\nwindow.benchFinder=finder;})();\n${cssSource}`;
const modes = ['finder-default', 'finder-configured', 'css-default', 'css-configured'];

function htmlFor(fixture) {
  const css =
    '<style>body{font-family:sans-serif;margin:24px}main,nav,section{display:flex;gap:12px;flex-wrap:wrap}button,a{padding:12px}td{padding:8px}</style>';
  let body = fixture.html;
  if (fixture.boundary === 'shadow') {
    body = '<customer-panel id="customer-panel"></customer-panel>';
  } else if (fixture.boundary === 'frame') {
    body = `<iframe name="customer-panel" srcdoc="${fixture.html.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></iframe>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8">${css}</head><body>${body}</body></html>`;
}

async function prepare(page, fixture, mutation) {
  await page.evaluate(
    ({ fixture, mutation }) => {
      let scope = document;
      let host;
      if (fixture.boundary === 'shadow') {
        host = document.querySelector('customer-panel');
        scope = host.attachShadow({ mode: 'open' });
        scope.innerHTML = fixture.html;
      } else if (fixture.boundary === 'frame') {
        host = document.querySelector('iframe');
        scope = host.contentDocument;
      }
      const body = scope.body ?? scope;
      if (mutation === 'equivalent-rerender') {
        const markup = body.innerHTML;
        body.innerHTML = markup;
      }
      const target = scope.querySelector('[data-oracle="target"]');
      if (!target) throw new Error('Fixture target missing');
      const clone = () => {
        const item = target.cloneNode(true);
        item.removeAttribute('data-oracle');
        return item;
      };
      if (mutation === 'unrelated-banner') {
        const banner = document.createElement('aside');
        banner.textContent = 'Service update';
        body.prepend(banner);
      }
      if (mutation === 'insert-before-target') {
        const item = clone();
        for (const attr of [...item.attributes]) item.removeAttribute(attr.name);
        item.textContent = 'Unrelated action';
        target.before(item);
      }
      if (mutation === 'wrap-target') {
        const wrapper = document.createElement('div');
        target.before(wrapper);
        wrapper.append(target);
      }
      if (mutation === 'reorder-records-or-controls') {
        const row = target.closest('tr');
        if (row) row.parentElement.prepend(row);
        else {
          const dialog = target.closest('[role="dialog"]');
          if (dialog) dialog.parentElement.append(dialog);
          else target.parentElement.append(target);
        }
      }
      if (mutation === 'rotate-generated-attributes') {
        for (const el of scope.querySelectorAll('*')) {
          if (/^control-\d+$/u.test(el.id)) el.id = el.id.replace(/\d+/u, '99123');
          for (const name of [...el.classList]) {
            if (name.startsWith('css-')) el.classList.replace(name, `${name}-rebuilt`);
          }
        }
      }
      if (mutation === 'switch-active-tab') {
        for (const el of scope.querySelectorAll('[aria-selected]')) {
          el.setAttribute('aria-selected', el.getAttribute('aria-selected') === 'true' ? 'false' : 'true');
        }
      }
      if (mutation === 'duplicate-visible-control') target.before(clone());
      if (mutation === 'remove-target') target.remove();
      if (mutation === 'reuse-attributes-for-wrong-control') {
        const wrong = clone();
        wrong.textContent = 'Delete account';
        if (wrong.hasAttribute('aria-label')) wrong.setAttribute('aria-label', 'Delete account');
        target.replaceWith(wrong);
      }
      if (mutation === 'target-disabled') {
        target.setAttribute('disabled', '');
        target.setAttribute('aria-disabled', 'true');
      }
      if (mutation === 'blocking-dialog') {
        const dialog = document.createElement('dialog');
        dialog.textContent = 'Confirm another operation';
        document.body.append(dialog);
        dialog.showModal();
      }
      for (const el of scope.querySelectorAll('[data-oracle]')) el.removeAttribute('data-oracle');
      target.removeAttribute('data-oracle');
      // Ground truth is outside DOM attributes/text available to the generators.
      window.benchOracle = { scope, host, target, boundary: fixture.boundary };
    },
    { fixture, mutation },
  );
}

async function generate(page) {
  await page.addScriptTag({ content: injection });
  return page.evaluate((modes) => {
    const { target, scope, host } = window.benchOracle;
    return modes.map((mode) => {
      const start = performance.now();
      try {
        const configured = mode.endsWith('configured');
        const find = (element, root) => {
          if (mode.startsWith('finder')) {
            return window.benchFinder(element, {
              root: root.body ?? root,
              ...(configured ? { className: () => false, idName: () => false } : {}),
            });
          }
          return window.CssSelectorGenerator.getCssSelector(element, {
            ...(root.nodeType === Node.DOCUMENT_FRAGMENT_NODE ? { root } : {}),
            ...(configured
              ? {
                  selectors: ['attribute', 'class', 'tag'],
                  ignoreGeneratedClassNames: true,
                }
              : {}),
          });
        };
        return {
          mode,
          selector: find(target, scope),
          hostSelector: host ? find(host, document) : null,
          ms: performance.now() - start,
        };
      } catch (error) {
        return { mode, generationError: error.message, ms: performance.now() - start };
      }
    });
  }, modes);
}

async function resolveCached(page, cached) {
  return page.evaluate((cached) => {
    const { target, boundary } = window.benchOracle;
    return cached.map((entry) => {
      if (entry.generationError) return { ...entry, outcome: 'generation-error' };
      try {
        let scope = document;
        if (entry.hostSelector) {
          const hosts = document.querySelectorAll(entry.hostSelector);
          if (hosts.length !== 1) return { ...entry, outcome: hosts.length ? 'ambiguous' : 'miss' };
          scope = boundary === 'shadow' ? hosts[0].shadowRoot : hosts[0].contentDocument;
          if (!scope) return { ...entry, outcome: 'miss' };
        }
        const elements = [...scope.querySelectorAll(entry.selector)];
        const selected = elements[0];
        const outcome =
          elements.length === 0
            ? 'miss'
            : elements.length > 1
              ? 'ambiguous'
              : selected === target
                ? 'correct'
                : 'wrong-target';
        const positional = /:nth-(?:child|of-type)\(/u.test(entry.selector + (entry.hostSelector ?? ''));
        return {
          ...entry,
          outcome,
          count: elements.length,
          positional,
          conservativeOutcome: positional ? 'rejected-positional' : outcome,
          selectedText: selected?.textContent?.trim() ?? null,
          targetText: target.textContent.trim(),
          targetConnected: target.isConnected,
          disabled: selected?.matches(':disabled,[aria-disabled="true"]') ?? false,
          modalOpen: !!document.querySelector('dialog[open]'),
        };
      } catch (error) {
        return { ...entry, outcome: 'resolution-error', error: error.message };
      }
    });
  }, cached);
}

const rows = [];
const liveRows = [];
const liveFailures = [];
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1100, height: 720 } });
  const page = await context.newPage();
  let currentFixture;
  await page.route('http://selector-benchmark.invalid/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: htmlFor(currentFixture) }),
  );
  for (let repeat = 0; repeat < repetitions; repeat++) {
    for (const fixture of fixtures) {
      currentFixture = fixture;
      await page.goto(`http://selector-benchmark.invalid/${fixture.id}`);
      await prepare(page, fixture, 'reload');
      const cached = await generate(page);
      const initial = await resolveCached(page, cached);
      for (const entry of initial) {
        if (!entry.generationError)
          assert.equal(entry.outcome, 'correct', `Invalid initial selector: ${fixture.id}/${JSON.stringify(entry)}`);
      }
      for (const mutation of mutations) {
        await page.reload();
        await prepare(page, fixture, mutation);
        const results = await resolveCached(page, cached);
        rows.push(...results.map((entry) => ({ fixture: fixture.id, mutation, repeat, ...entry })));
        if (repeat === 0 && fixture.id === 'row-text-only' && mutation === 'reorder-records-or-controls') {
          await page.screenshot({ path: resolve(artifacts, 'row-reorder.png'), fullPage: true });
        }
      }
    }
    console.log(`Synthetic repetition ${repeat + 1}/${repetitions} complete`);
  }
  const publicCases = [
    { site: 'playwright-todomvc', url: 'https://demo.playwright.dev/todomvc/', targets: ['input.new-todo', 'h1'] },
    {
      site: 'the-internet',
      url: 'https://the-internet.herokuapp.com/login',
      targets: ['input[name="username"]', 'button[type="submit"]'],
    },
    {
      site: 'saucedemo',
      url: 'https://www.saucedemo.com/',
      targets: ['input[data-test="username"]', 'input[data-test="login-button"]'],
    },
  ];
  for (const spec of publicCases) {
    for (const targetSelector of spec.targets) {
      try {
        await page.goto(spec.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await page.locator(targetSelector).waitFor({ state: 'visible', timeout: 10000 });
        await page.locator(targetSelector).evaluate((target) => {
          window.benchOracle = { target, scope: document };
        });
        const cached = await generate(page);
        const initial = await resolveCached(page, cached);
        for (const entry of initial) {
          if (!entry.generationError)
            assert.equal(
              entry.outcome,
              'correct',
              `Invalid live initial selector: ${spec.site}/${JSON.stringify(entry)}`,
            );
        }
        for (let repeat = 0; repeat < repetitions; repeat++) {
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 25000 });
          await page.locator(targetSelector).waitFor({ state: 'visible', timeout: 10000 });
          await page.locator(targetSelector).evaluate((target) => {
            window.benchOracle = { target, scope: document };
          });
          liveRows.push(
            ...(await resolveCached(page, cached)).map((entry) => ({
              site: spec.site,
              url: spec.url,
              targetSelector,
              repeat,
              ...entry,
            })),
          );
        }
      } catch (error) {
        liveFailures.push({ site: spec.site, targetSelector, error: error.message });
      }
    }
    console.log(`Public read-only page completed: ${spec.site}`);
  }
} finally {
  await browser.close();
}

const summary = modes.map((mode) => {
  const subset = rows.filter((row) => row.mode === mode);
  const counts = {};
  for (const row of subset) counts[row.outcome] = (counts[row.outcome] ?? 0) + 1;
  const generation = subset
    .filter((row) => row.mutation === 'reload')
    .map((row) => row.ms)
    .sort((a, b) => a - b);
  return {
    mode,
    cases: subset.length,
    counts,
    generationMedianMs: generation[Math.floor(generation.length / 2)],
    generationP95Ms: generation[Math.floor(generation.length * 0.95)],
    nonPositionalWrong: subset.filter((row) => row.outcome === 'wrong-target' && !row.positional).length,
  };
});
await mkdir(artifacts, { recursive: true });
await writeFile(
  resolve(artifacts, 'synthetic-results.json'),
  JSON.stringify(
    {
      timestamp: new Date().toISOString(),
      browser: 'Chromium via existing Playwright',
      repetitions,
      fixtures: fixtures.length,
      mutations,
      modes,
      sourceHashes: {
        finder: createHash('sha256').update(finderSource).digest('hex'),
        css: createHash('sha256').update(cssSource).digest('hex'),
      },
      summary,
      rows,
    },
    null,
    2,
  ) + '\n',
);
console.log(JSON.stringify(summary, null, 2));
await writeFile(
  resolve(artifacts, 'public-results.json'),
  JSON.stringify(
    { timestamp: new Date().toISOString(), repetitions, rows: liveRows, failures: liveFailures },
    null,
    2,
  ) + '\n',
);
console.log(
  JSON.stringify(
    {
      publicReloadObservations: liveRows.length,
      publicWrongTargets: liveRows.filter((row) => row.outcome === 'wrong-target').length,
      publicFailures: liveFailures,
    },
    null,
    2,
  ),
);
