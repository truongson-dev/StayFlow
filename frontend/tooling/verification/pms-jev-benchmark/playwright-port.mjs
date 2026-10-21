/* global chrome, document, window, Node */
import { chromium } from 'playwright';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPmsPlaywrightRuntime } from '../../build/pms-playwright-runtime.mjs';
import {
  NETWORK_CAP,
  NETWORK_QUIET,
  watchRequests,
} from '../../../app/extension/src/shared/platform/pms-navigation/requests.ts';

/** Deadlines are failure detectors, not waits: an expired one fails and names its step. */
export const deadlines = { launch: 30_000, navigation: 45_000, bridge: 15_000, settle: 15_000, dom: 20_000 };

export function within(ms, label, operation) {
  let timer;
  return Promise.race([
    Promise.resolve(operation).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} exceeded ${ms / 1000}s`)), ms);
    }),
  ]);
}

/**
 * Chromium with a throwaway MV3 extension that carries ONLY the real PMS page
 * runtime (`buildPmsPlaywrightRuntime`, the same bytes the Extension ships).
 * Observation runs in the extension's ISOLATED world through chrome.scripting,
 * exactly as `PmsNavigationBrowser` (app/extension/src/shared/platform/pms-navigation/index.ts)
 * does. The legacy cursor executor is not injected: it draws only during a click.
 */
export async function launchPmsBrowser({ headless = true, viewport = { width: 1440, height: 900 } } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'stayflow-pms-jev-'));
  let context;
  try {
    await writeFile(
      join(directory, 'manifest.json'),
      JSON.stringify({
        manifest_version: 3,
        name: 'PMS Jev benchmark observer',
        version: '1.0',
        permissions: ['scripting', 'tabs', 'webNavigation', 'webRequest'],
        host_permissions: ['<all_urls>'],
        background: { service_worker: 'worker.js' },
      }),
    );
    // The Extension's own request watch (`watchRequests`), one per tab, started by the first call that can start a request.
    await writeFile(
      join(directory, 'worker.js'),
      `chrome.runtime.onInstalled.addListener(() => {});
const watchRequests = ${watchRequests.toString()};
const watches = new Map();
globalThis.watchTab = (tabId, origin) => {
  if (!watches.has(tabId)) watches.set(tabId, watchRequests(chrome.webRequest, tabId, origin));
  return watches.get(tabId);
};`,
    );
    await writeFile(join(directory, 'pms-playwright-runtime.js'), buildPmsPlaywrightRuntime());
    context = await within(
      deadlines.launch,
      'browser launch',
      chromium.launchPersistentContext(join(directory, 'profile'), {
        channel: 'chromium',
        headless,
        viewport,
        locale: 'vi-VN',
        timezoneId: 'Asia/Ho_Chi_Minh',
        args: [`--disable-extensions-except=${directory}`, `--load-extension=${directory}`],
      }),
    );
    context.setDefaultTimeout(deadlines.navigation);
    const worker =
      context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: deadlines.launch }));
    const page = context.pages()[0] ?? (await context.newPage());
    const tabId = async () => {
      const url = page.url();
      const id = await within(
        deadlines.bridge,
        'tab lookup',
        worker.evaluate(async (target) => (await chrome.tabs.query({})).find((tab) => tab.url === target)?.id, url),
      );
      if (typeof id !== 'number') throw new Error('PMS tab not found');
      return id;
    };
    // The Extension watches the tab's requests from its first click or load (PmsNavigationBrowser.watch).
    const watching = async (origin) => {
      const id = await tabId();
      await within(
        deadlines.bridge,
        'request watch',
        worker.evaluate(({ tab, at }) => void globalThis.watchTab(tab, at), { tab: id, at: origin }),
      );
    };
    // Whether the mouse rests where a committed HOVER put it (see execute).
    const pointer = { holding: false };
    return {
      page,
      context,
      tabId,
      observe: async (allowedOrigin) => observe(worker, await tabId(), allowedOrigin),
      settle: async (allowedOrigin) => settle(worker, await tabId(), allowedOrigin),
      scroll: async (allowedOrigin) => scroll(worker, await tabId(), allowedOrigin),
      execute: async (action, observation) => {
        await watching(new URL(page.url()).origin);
        return execute(worker, page, await tabId(), action, observation, pointer);
      },
      // Same arrival rule as PmsNavigationBrowser.open: where the settled tab landed (the address, the PMS's sign-in
      // page `signIn`, or another page of the PMS; every other page counts as the sign-in page while `signIn` is unknown).
      async open(allowedOrigin, url, signIn) {
        if (new URL(url).origin !== allowedOrigin) throw new Error('NAVIGATION_ORIGIN_CHANGED');
        await watching(allowedOrigin);
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        // A single-page PMS sends a signed-out tab to its login page after the load: the address counts once settled.
        if (!(await settle(worker, await tabId(), allowedOrigin)).settled) throw new Error('NAVIGATION_SETTLE_TIMEOUT');
        const landed = page.url();
        if (withoutQuery(landed) === withoutQuery(url)) return { kind: 'SHOWN' };
        if (!signIn || withoutQuery(landed) === withoutQuery(signIn)) return { kind: 'SIGN_IN' };
        return { kind: 'MOVED', url: landed };
      },
      dom: () => domRecord(page, new URL(page.url()).origin),
      async close() {
        try {
          await within(deadlines.launch, 'browser close', context.close());
        } finally {
          await rm(directory, { recursive: true, force: true });
        }
      },
    };
  } catch (error) {
    await context?.close().catch(() => undefined);
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

/** An address as an observation names it: no query, also none in a hash route. */
function withoutQuery(value) {
  const url = new URL(value);
  url.search = '';
  url.hash = url.hash.split('?')[0] ?? '';
  return url.href;
}

/** Same frame policy as PmsNavigationBrowser.observe: cross-origin frames stay opaque nodes. */
async function observe(worker, tabId, allowedOrigin) {
  return within(
    deadlines.bridge,
    'observe',
    worker.evaluate(
      async ({ id, origin }) => {
        const frames = (await chrome.webNavigation.getAllFrames({ tabId: id })).sort((a, b) => a.frameId - b.frameId);
        const result = [];
        for (const frame of frames) {
          if (frame.url !== 'about:blank' && new URL(frame.url).origin !== origin) {
            result.push({
              frameId: frame.frameId,
              url: new URL(frame.url).origin,
              documentId: 'out-of-scope',
              revision: 0,
              tree: [{ role: 'iframe', name: new URL(frame.url).origin, unavailable: 'CROSS_ORIGIN_FRAME' }],
              candidates: [],
            });
            continue;
          }
          await chrome.scripting.executeScript({
            target: { tabId: id, frameIds: [frame.frameId] },
            files: ['/pms-playwright-runtime.js'],
            world: 'ISOLATED',
          });
          const [injected] = await chrome.scripting.executeScript({
            target: { tabId: id, frameIds: [frame.frameId] },
            world: 'ISOLATED',
            args: [frame.frameId],
            func: (frameId) => {
              try {
                return { observation: globalThis.__stayflowPmsNavigationV1?.snapshot(frameId) };
              } catch (error) {
                return { error: String(error?.message ?? error) };
              }
            },
          });
          if (!injected?.result?.observation)
            throw new Error(`NAVIGATION_OBSERVATION_FAILED ${injected?.result?.error ?? ''}`.trim());
          result.push(injected.result.observation);
        }
        return { frames: result };
      },
      { id: tabId, origin: allowedOrigin },
    ),
  );
}

/** Same rule as PmsNavigationBrowser.scroll: each same-origin frame to its end; a hidden tab is refused. */
async function scroll(worker, tabId, allowedOrigin) {
  const shown = await within(
    deadlines.bridge,
    'scroll',
    worker.evaluate(
      async ({ id, origin }) => {
        for (const frame of await chrome.webNavigation.getAllFrames({ tabId: id })) {
          if (frame.url !== 'about:blank' && new URL(frame.url).origin !== origin) continue;
          await chrome.scripting.executeScript({
            target: { tabId: id, frameIds: [frame.frameId] },
            files: ['/pms-playwright-runtime.js'],
            world: 'ISOLATED',
          });
          const [result] = await chrome.scripting.executeScript({
            target: { tabId: id, frameIds: [frame.frameId] },
            world: 'ISOLATED',
            func: () => globalThis.__stayflowPmsNavigationV1?.scroll(),
          });
          if (!result?.result?.shown) return false;
        }
        return true;
      },
      { id: tabId, origin: allowedOrigin },
    ),
  );
  if (!shown) throw new Error('NAVIGATION_TAB_HIDDEN');
}

/**
 * Same rule as PmsNavigationBrowser.settle: the tab's requests quiet for `NETWORK_QUIET` ms (until `NETWORK_CAP`) and the
 * runtime's own settle (ARIA quiet 250 ms, no resource completed from any origin for `NETWORK_QUIET` ms, 5 s cap) per
 * same-origin frame; outcome is recorded, not hidden.
 */
async function settle(worker, tabId, allowedOrigin) {
  const started = Date.now();
  const settled = await within(
    deadlines.settle,
    'settle',
    worker.evaluate(
      async ({ id, origin, quiet, capMs }) => {
        const requests = globalThis.watchTab(id, origin);
        const deadline = Date.now() + 10_000;
        while ((await chrome.tabs.get(id)).status !== 'complete') {
          if (Date.now() > deadline) return false;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        const frames = async () => {
          for (const frame of await chrome.webNavigation.getAllFrames({ tabId: id })) {
            if (frame.url !== 'about:blank' && new URL(frame.url).origin !== origin) continue;
            await chrome.scripting.executeScript({
              target: { tabId: id, frameIds: [frame.frameId] },
              files: ['/pms-playwright-runtime.js'],
              world: 'ISOLATED',
            });
            const [result] = await chrome.scripting.executeScript({
              target: { tabId: id, frameIds: [frame.frameId] },
              world: 'ISOLATED',
              args: [frame.frameId, quiet],
              func: async (frameId, resourceQuiet) => {
                try {
                  await globalThis.__stayflowPmsNavigationV1?.settle(frameId, resourceQuiet);
                  return true;
                } catch {
                  return false;
                }
              },
            });
            if (result?.result !== true) return false;
          }
          return true;
        };
        const cap = Date.now() + capMs;
        do {
          await requests.idle(quiet, cap, new AbortController().signal);
          if (!(await frames())) return false;
        } while (!requests.quietFor(quiet) && Date.now() < cap);
        return true;
      },
      { id: tabId, origin: allowedOrigin, quiet: NETWORK_QUIET, capMs: NETWORK_CAP },
    ),
  );
  return { settled, settleMs: Date.now() - started };
}

/** CLICK through the runtime's guarded click; HOVER as prepare/commit plus a real mouse move (CDP, as the Extension). */
async function execute(worker, page, tabId, action, observation, pointer) {
  const frame = observation.frames.find((item) => item.frameId === action.frameId);
  if (!frame || !frame.candidates.some((item) => item.ref === action.ref)) throw new Error('NAVIGATION_UNKNOWN_REF');
  const request = { ref: action.ref, documentId: frame.documentId, revision: frame.revision };
  const run = (func, args) =>
    within(
      deadlines.bridge,
      `execute ${action.kind}`,
      worker.evaluate(
        async ({ id, frameId, source, input }) => {
          const [result] = await chrome.scripting.executeScript({
            target: { tabId: id, frameIds: [frameId] },
            world: 'ISOLATED',
            args: [source, input],
            func: async (code, value) => {
              try {
                // Indirect call of a fixed bridge method name; no page code is evaluated.
                return { value: await globalThis.__stayflowPmsNavigationV1?.[code](value) };
              } catch (error) {
                return { error: String(error?.message ?? error) };
              }
            },
          });
          return result?.result;
        },
        { id: tabId, frameId: action.frameId, source: func, input: args },
      ),
    );
  if (action.kind === 'CLICK') {
    const result = await run('click', request);
    if (result?.value?.clicked !== true) throw new Error(result?.error ?? 'NAVIGATION_EXECUTION_FAILED');
    // As the Extension: a click ends a held hover, and the pointer leaves the page with it.
    if (pointer.holding) await within(deadlines.bridge, 'hover release', page.mouse.move(-1, -1));
    pointer.holding = false;
    return;
  }
  const prepared = await run('prepareHover', request);
  const ticket = prepared?.value?.ticket;
  if (!ticket) throw new Error(prepared?.error ?? 'NAVIGATION_EXECUTION_FAILED');
  const committed = await run('commitHover', ticket);
  const point = committed?.value;
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
    throw new Error(committed?.error ?? 'NAVIGATION_EXECUTION_FAILED');
  await within(deadlines.bridge, 'hover move', page.mouse.move(point.x, point.y));
  pointer.holding = true;
}

/**
 * DOM evidence the ARIA tree does not carry (status classes, colours, attributes,
 * form values) for same-origin frames: one flat element list per frame. Read-only.
 */
async function domRecord(page, origin) {
  const frames = [];
  for (const frame of page.frames()) {
    const url = frame.url();
    if (url !== 'about:blank' && new URL(url).origin !== origin) continue;
    const elements = await within(
      deadlines.dom,
      'DOM record',
      frame.evaluate(() => {
        const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META']);
        const keep = /^(?:id|role|href|title|name|type|placeholder|for|formcontrolname|aria-.+|data-.+)$/u;
        const transparent = 'rgba(0, 0, 0, 0)';
        const list = [];
        const visit = (element, parent) => {
          if (skip.has(element.tagName)) return;
          const style = window.getComputedStyle(element);
          const record = { i: list.length, p: parent, tag: element.tagName.toLowerCase() };
          const classes = typeof element.className === 'string' ? element.className.trim() : '';
          if (classes) record.cls = classes.split(/\s+/u);
          const attrs = {};
          for (const attribute of element.attributes)
            if (keep.test(attribute.name)) attrs[attribute.name] = attribute.value.slice(0, 500);
          if ('value' in element && typeof element.value === 'string' && element.value) attrs.value = element.value;
          if (element.checked === true) attrs.checked = 'true';
          if (element.disabled === true) attrs.disabled = 'true';
          if (Object.keys(attrs).length) record.attrs = attrs;
          const own = [...element.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent)
            .join(' ')
            .replace(/\s+/gu, ' ')
            .trim();
          if (own) record.text = own.slice(0, 300);
          if (style.display === 'none' || style.visibility === 'hidden') record.hidden = true;
          const colours = {};
          if (style.backgroundColor !== transparent) colours.bg = style.backgroundColor;
          if (parseFloat(style.borderTopWidth) > 0) colours.border = style.borderTopColor;
          if (parseFloat(style.borderLeftWidth) > 0 && style.borderLeftColor !== style.borderTopColor)
            colours.borderLeft = style.borderLeftColor;
          if (own) colours.color = style.color;
          if (Object.keys(colours).length) record.style = colours;
          list.push(record);
          if (element.tagName === 'svg') return;
          for (const child of element.children) visit(child, record.i);
          if (element.shadowRoot) for (const child of element.shadowRoot.children) visit(child, record.i);
        };
        visit(document.documentElement, -1);
        return list;
      }),
    );
    frames.push({ url, elements });
  }
  return frames;
}
