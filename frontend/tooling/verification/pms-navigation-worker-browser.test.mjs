/* global chrome, document */
import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium } from 'playwright';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';

let directory, context, server, ui, pms, tabId;
let opaqueObserved = false;
let deny = false;
let holdGuard = false,
  releaseGuard;
const nodes = new Map(),
  edges = new Map(),
  decisions = new Map();
const calls = [],
  outcomes = [];
const origin = 'http://localhost:18763';
const flatten = (items) =>
  items.flatMap((item) => (typeof item === 'object' && item ? [item, ...flatten(item.children ?? [])] : []));
// Any evidence the server receives may carry the opaque frame; a known screen is not described again.
const observeOpaque = (canonical) => {
  opaqueObserved ||= JSON.parse(canonical).frames.some((frame) =>
    frame.tree.some((node) => node.unavailable === 'CROSS_ORIGIN_FRAME'),
  );
};
const extension = resolve('app/extension/.output/chrome-mv3');
beforeAll(async () => {
  await stat(join(extension, 'pms-playwright-runtime.js'));
  directory = await mkdtemp(join(tmpdir(), 'pms-navigation-worker-'));
  server = createServer(async (request, response) => {
    if (request.url.startsWith('/pms')) {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      if (request.url.startsWith('/pms-cover')) {
        // A script-driven hover menu that opens over its own trigger and closes on mouseleave.
        response.end(`<html><body><h1>Cover</h1>
          <div id="wrap" style="position:relative;width:200px"><button>Menu</button>
          <div id="items" hidden style="position:absolute;top:0;left:0;width:200px;z-index:1;background:#fff"><button>History</button></div></div>
          <script>const wrap=document.querySelector('#wrap'),items=document.querySelector('#items');
          wrap.addEventListener('mouseenter',()=>{items.hidden=false});wrap.addEventListener('mouseleave',()=>{items.hidden=true});</script>
        </body></html>`);
        return;
      }
      if (request.url.startsWith('/pms-late')) {
        // A screen whose content arrives from a slow request after the click, with nothing else changing meanwhile.
        response.end(`<html><body><h1>A</h1>
          <button onclick="fetch('/late-data').then(() => { document.querySelector('h1').textContent = 'E'; })">Open next screen</button>
        </body></html>`);
        return;
      }
      if (request.url.startsWith('/pms-cross')) {
        // Two requests to a second origin the Extension holds no host permission for, the second sent when the first
        // answers: the Extension sees neither in flight, only the page sees each one complete.
        const second = 'http://127.0.0.1:18763';
        response.end(`<html><body><h1>A</h1>
          <button onclick="fetch('${second}/late-data?ms=200').then(() => fetch('${second}/late-data?ms=200')).then(() => { document.querySelector('h1').textContent = 'E'; })">Open next screen</button>
        </body></html>`);
        return;
      }
      if (request.url.startsWith('/pms-header')) {
        // A header hover menu that stays on the page: while hovered, its items cover the screen its item opens.
        response.end(`<html><style>.menu{position:relative;width:240px}.menu .items{display:none;position:absolute;top:100%;left:0;width:240px;height:160px;background:#fff;z-index:1}.menu:hover > .items{display:block}</style><body>
          <h1>A</h1><nav class="menu"><button>Menu</button><div class="items"><button onclick="document.querySelector('#list').hidden=false;document.querySelector('h1').textContent='B'">List</button></div></nav>
          <section id="list" hidden><button onclick="document.querySelector('h1').textContent='E'">Detail</button></section>
        </body></html>`);
        return;
      }
      if (request.url.startsWith('/pms-hover')) {
        response.end(`<html><style>.menu .items{display:none}.menu:hover > .items{display:block}#detail{margin-top:200px}</style><body>
          <h1>A</h1><div id="start" class="menu"><button>Menu</button><div class="items"><button onclick="document.querySelector('#start').hidden=true;document.querySelector('#list').hidden=false;document.querySelector('h1').textContent='B'">List</button></div></div>
          <section id="list" hidden><button onclick="document.querySelector('#list').hidden=true;document.querySelector('#detail').hidden=false;document.querySelector('h1').textContent='C'">Detail</button></section>
          <section id="detail" hidden><div class="menu"><button>More</button><div class="items"><button onclick="document.querySelector('#detail').hidden=true;document.querySelector('h1').textContent='E'">History</button></div></div></section>
        </body></html>`);
        return;
      }
      response.end(
        `<html><body>${request.url.includes('?widget') ? '<iframe src="http://127.0.0.1:18763/widget" title="Support widget"></iframe>' : ''}<h1>A</h1><button onclick="document.querySelector('h1').textContent = document.querySelector('h1').textContent === 'A' ? 'B' : 'E'">Open next screen</button></body></html>`,
      );
      return;
    }
    if (request.url === '/widget') {
      response.setHeader('content-type', 'text/html');
      response.end('<p>Support</p>');
      return;
    }
    response.setHeader('content-type', 'application/json');
    if (request.url.startsWith('/late-data')) {
      // Answers after `ms`; reachable from the PMS page at its own address and at the second origin 127.0.0.1.
      response.setHeader('access-control-allow-origin', '*');
      setTimeout(() => response.end('{}'), Number(new URL(request.url, origin).searchParams.get('ms') ?? 1500));
      return;
    }
    if (!request.url.startsWith('/api/pms-automation/')) {
      response.statusCode = 404;
      response.end('{}');
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
    let result;
    if (request.url.endsWith('/runs'))
      result = {
        id: randomUUID(),
        goal: body.goal,
        expect: body.expect,
        limits: {
          maxSteps: 15,
          maxModelCalls: 60,
          maxObservations: 80,
          maxDurationMs: 30_000,
          maxContextChars: 32_000,
          recordSteps: 3,
          maxRunSteps: 400,
        },
      };
    if (request.url.endsWith('/graph')) result = { nodes: [...nodes.values()], edges: [...edges.values()] };
    if (request.url.endsWith('/nodes')) {
      observeOpaque(body.evidence.canonical);
      const frames = JSON.parse(body.evidence.canonical).frames;
      const tree = flatten(frames[0].tree);
      result = {
        screen: body.evidence.screen.id,
        route: body.evidence.screen.route,
        skeleton: body.evidence.screen.skeleton,
        description: tree.find((item) => item.role === 'heading')?.name ?? 'Observed screen',
      };
      nodes.set(result.screen, result);
      result = { ...result, charged: true };
    }
    if (request.url.endsWith('/decisions')) {
      calls.push(body.kind);
      observeOpaque(body.source.canonical);
      let answer = 'UNCERTAIN';
      if (body.kind === 'GOAL')
        answer = flatten(JSON.parse(body.source.canonical).frames[0].tree).some(
          (item) => item.role === 'heading' && item.name === 'E',
        )
          ? 'YES'
          : 'NO';
      if (body.kind === 'GUARD') {
        if (holdGuard)
          await new Promise((resolve) => {
            releaseGuard = resolve;
          });
        answer = deny ? 'NO' : 'YES';
      }
      if (body.kind === 'JUDGE') {
        // As the server: a Judge must present the ticket its Guard approval issued for this action.
        const guard = [...decisions.values()].find((item) => item.ticket && item.ticket === body.ticket);
        if (
          !guard ||
          JSON.stringify(guard.action) !== JSON.stringify(body.action) ||
          guard.source !== body.source.state
        ) {
          response.statusCode = 409;
          response.end('{}');
          return;
        }
        answer = body.source.state !== body.target.state ? 'VALID' : 'NO_PROGRESS';
      }
      if (body.kind === 'EXPLORE' || body.kind === 'RECOVER') {
        const preferred = body.choices.find((choice) => {
          const item = JSON.parse(choice.description);
          return ['List', 'Detail', 'History'].includes(item.name)
            ? item.action === 'CLICK'
            : ['Menu', 'More'].includes(item.name) && item.action === 'HOVER';
        });
        // Prefer visible child actions over reopening their parent menu.
        const child = body.choices.find((choice) => {
          const item = JSON.parse(choice.description);
          return ['List', 'Detail', 'History'].includes(item.name) && item.action === 'CLICK';
        });
        answer = (child ?? preferred ?? body.choices[0])?.id ?? 'NONE';
      }
      if (body.kind === 'FRONTIER')
        answer = body.choices.find((choice) => choice.id !== body.source.screen.id)?.id ?? 'NONE';
      result = {
        id: randomUUID(),
        requestId: body.requestId,
        source: body.source.state,
        kind: body.kind,
        answer,
        probability: 1,
        charged: true,
        ticket: body.kind === 'GUARD' && answer === 'YES' ? randomBytes(32).toString('base64url') : null,
      };
      decisions.set(result.id, {
        ...result,
        sourceScreen: body.source.screen.id,
        targetScreen: body.target?.screen.id,
        action: body.action,
        context: body.context,
      });
    }
    if (request.url.endsWith('/transitions')) {
      const guard = decisions.get(body.guardDecisionId),
        judge = decisions.get(body.judgeDecisionId);
      if (
        guard?.answer !== 'YES' ||
        judge?.answer !== 'VALID' ||
        judge.targetScreen !== body.target ||
        guard.sourceScreen !== body.source ||
        body.sourceScreen?.id !== body.source ||
        body.targetScreen?.id !== body.target ||
        judge.source !== guard.source
      ) {
        response.statusCode = 409;
        response.end('{}');
        return;
      }
      result = { source: body.source, target: body.target, action: body.action };
      edges.set(`${body.source}:${body.target}`, result);
    }
    if (request.url.endsWith('/finish')) {
      outcomes.push(body.outcome);
      response.statusCode = 204;
      response.end();
      return;
    }
    if (!result) response.statusCode = 404;
    response.end(JSON.stringify(result ?? {}));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(18763, resolve);
  });
  context = await chromium.launchPersistentContext(join(directory, 'profile'), {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  ui = await context.newPage();
  await ui.goto(`chrome-extension://${id}/auth-window.html`);
  pms = await context.newPage();
  await pms.goto(`${origin}/pms`);
  tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost:18763/pms' }))[0].id);
  expect(
    await message({
      type: 'PMS_SESSION',
      token: 'fixture-only',
      scope: 'navigation-fixture',
      accommodationId: 'hotel',
    }),
  ).toMatchObject({ ok: true });
}, 30_000);
afterAll(async () => {
  await context?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (directory) await rm(directory, { recursive: true, force: true });
});
async function message(input) {
  return ui.evaluate((value) => chrome.runtime.sendMessage(value), input);
}
async function run() {
  expect(await message({ type: 'PMS_NAVIGATE', tabId, origin, goal: 'E' })).toMatchObject({ ok: true });
  await expect
    .poll(async () => (await message({ type: 'PMS_NAVIGATION_STATE' })).state?.navigation?.running, { timeout: 20_000 })
    .toBe(false);
  return (await message({ type: 'PMS_NAVIGATION_STATE' })).state.navigation;
}
test('built Extension discovers A to B to E then replays its graph with fresh guarded refs', async () => {
  const first = await run();
  expect(first.outcome).toBe('REACHED');
  expect(await pms.locator('h1').textContent()).toBe('E');
  expect(edges.size).toBe(2);
  expect(calls.filter((kind) => kind === 'EXPLORE')).toHaveLength(2);
  const judgment = [...decisions.values()].find((value) => value.kind === 'JUDGE');
  expect(JSON.parse(judgment.context).after.rows.length).toBeGreaterThan(0);
  await pms.reload();
  // Allocate a real Playwright ref, then replace the DOM node with equivalent
  // markup. Its new ref must differ while semantic state and locator stay equal.
  const snapshot = () =>
    ui.evaluate(async (id) => {
      await chrome.scripting.executeScript({ target: { tabId: id }, files: ['pms-playwright-runtime.js'] });
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: id },
        func: () => globalThis.__stayflowPmsNavigationV1.snapshot(0),
      });
      return result.result;
    }, tabId);
  const oldRef = (await snapshot()).candidates.find((item) => item.name === 'Open next screen').ref;
  await pms.evaluate(() => {
    const button = document.querySelector('button');
    button.replaceWith(button.cloneNode(true));
  });
  const newRef = (await snapshot()).candidates.find((item) => item.name === 'Open next screen').ref;
  expect(newRef).not.toBe(oldRef);
  calls.length = 0;
  decisions.clear();
  expect((await run()).outcome).toBe('REACHED');
  expect(
    [...decisions.values()].filter((item) => item.kind === 'GUARD').every((item) => item.action.ref === newRef),
  ).toBe(true);
  expect(calls.filter((kind) => kind === 'EXPLORE')).toHaveLength(0);
  expect(calls.filter((kind) => kind === 'GUARD')).toHaveLength(2);
  expect(calls.filter((kind) => kind === 'JUDGE')).toHaveLength(2);
}, 45_000);
test('built worker enforces guard on cache hits and clears node context across sessions', async () => {
  deny = true;
  await pms.reload();
  calls.length = 0;
  expect((await run()).outcome).toBe('EXHAUSTED');
  expect(await pms.locator('h1').textContent()).toBe('A');
  expect(calls).toContain('GUARD');
  expect(calls).not.toContain('JUDGE');
  await message({ type: 'PMS_SESSION', token: null, scope: null });
  expect((await message({ type: 'PMS_NAVIGATION_STATE' })).state.navigation).toBeNull();
  expect(outcomes).toEqual(['REACHED', 'REACHED', 'EXHAUSTED']);
}, 30_000);

test('stopping during a pending guard prevents the click and closes the run', async () => {
  deny = false;
  holdGuard = true;
  calls.length = 0;
  await message({ type: 'PMS_SESSION', token: 'fixture-only', scope: 'navigation-fixture', accommodationId: 'hotel' });
  await pms.reload();
  try {
    expect(await message({ type: 'PMS_NAVIGATE', tabId, origin, goal: 'E' })).toMatchObject({ ok: true });
    await expect.poll(() => calls.includes('GUARD'), { timeout: 10_000 }).toBe(true);
    expect(await message({ type: 'PMS_STOP' })).toMatchObject({ ok: true });
    expect((await message({ type: 'PMS_NAVIGATION_STATE' })).state.navigation.outcome).toBe('CANCELLED');
    expect(await pms.locator('h1').textContent()).toBe('A');
    expect(calls).not.toContain('JUDGE');
    expect(outcomes.at(-1)).toBe('CANCELLED');
  } finally {
    holdGuard = false;
    releaseGuard?.();
  }
}, 20_000);

test('an inaccessible support iframe is explicit evidence and does not block PMS navigation', async () => {
  await pms.goto(`${origin}/pms?widget`);
  opaqueObserved = false;
  expect((await run()).outcome).toBe('REACHED');
  expect(opaqueObserved).toBe(true);
  expect(await pms.locator('h1').textContent()).toBe('E');
});

test('built worker discovers and replays five steps including real CSS hover menus', async () => {
  nodes.clear();
  edges.clear();
  calls.length = 0;
  decisions.clear();
  await pms.goto(`${origin}/pms-hover`);
  expect((await run()).outcome).toBe('REACHED');
  expect(await pms.locator('h1').textContent()).toBe('E');
  expect(edges.size).toBe(5);
  expect([...edges.values()].filter((edge) => edge.action.kind === 'HOVER')).toHaveLength(2);
  expect(calls.filter((kind) => kind === 'GUARD')).toHaveLength(5);
  expect(calls.filter((kind) => kind === 'JUDGE')).toHaveLength(5);
  expect(
    await ui.evaluate(async (id) => {
      try {
        await chrome.debugger.sendCommand({ tabId: id }, 'Page.getLayoutMetrics');
        return false;
      } catch {
        return true;
      }
    }, tabId),
  ).toBe(true);
  await pms.reload();
  calls.length = 0;
  expect((await run()).outcome).toBe('REACHED');
  expect(calls.filter((kind) => kind === 'EXPLORE')).toHaveLength(0);
  expect(calls.filter((kind) => kind === 'GUARD')).toHaveLength(5);
  expect(calls.filter((kind) => kind === 'JUDGE')).toHaveLength(5);
}, 45_000);

test('a click ends a held hover, so a menu that stays on the page does not cover the next screen', async () => {
  nodes.clear();
  edges.clear();
  calls.length = 0;
  decisions.clear();
  await pms.goto(`${origin}/pms-header`);
  expect((await run()).outcome).toBe('REACHED');
  expect(await pms.locator('h1').textContent()).toBe('E');
  // Hover Menu, click List, click Detail: no attempt is lost to the menu covering Detail.
  expect([...edges.values()].map((edge) => edge.action.kind)).toEqual(['HOVER', 'CLICK', 'CLICK']);
  expect(calls.filter((kind) => kind === 'GUARD')).toHaveLength(3);
  expect(await pms.locator('.items').isVisible()).toBe(false);
}, 45_000);

test('a held hover stays marked under its own menu and ignores the person pointer', async () => {
  await pms.goto(`${origin}/pms-cover`);
  const snapshot = () =>
    ui.evaluate(async (id) => {
      await chrome.scripting.executeScript({ target: { tabId: id }, files: ['pms-playwright-runtime.js'] });
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: id },
        func: () => globalThis.__stayflowPmsNavigationV1.snapshot(0),
      });
      return result.result;
    }, tabId);
  const observed = await snapshot();
  const menu = observed.candidates.find((item) => item.name === 'Menu');
  const point = await ui.evaluate(
    async ([id, request]) => {
      const [prepared] = await chrome.scripting.executeScript({
        target: { tabId: id },
        args: [request],
        func: (input) => globalThis.__stayflowPmsNavigationV1.prepareHover(input),
      });
      const [committed] = await chrome.scripting.executeScript({
        target: { tabId: id },
        args: [prepared.result.ticket],
        func: (ticket) => globalThis.__stayflowPmsNavigationV1.commitHover(ticket),
      });
      return committed.result;
    },
    [tabId, { ref: menu.ref, documentId: observed.documentId, revision: observed.revision }],
  );
  // The engine's pointer opens the menu, which now covers that very point.
  await pms.mouse.move(point.x, point.y);
  await expect.poll(() => pms.locator('#items').isVisible()).toBe(true);
  expect(await pms.evaluate(([x, y]) => document.elementFromPoint(x, y)?.textContent, [point.x, point.y])).toBe(
    'History',
  );
  // The person moves the mouse away while DiAgent drives: the menu stays open.
  await pms.mouse.move(5, 400);
  expect(await pms.locator('#items').isVisible()).toBe(true);
  const held = await snapshot();
  expect(flatten(held.tree).find((node) => node.name === 'Menu')?.hovered).toBe(true);
  expect(held.candidates.some((item) => item.name === 'History')).toBe(true);
  // Once DiAgent lets go, the person's pointer is the page's again.
  await ui.evaluate(
    (id) =>
      chrome.scripting.executeScript({
        target: { tabId: id },
        func: () => globalThis.__stayflowPmsNavigationV1.cancel(),
      }),
    tabId,
  );
  // (The browser already counts the pointer as outside, so it re-enters before leaving.)
  await pms.mouse.move(point.x, point.y);
  await pms.mouse.move(5, 410);
  await expect.poll(() => pms.locator('#items').isVisible()).toBe(false);
});

test('a click is judged on the screen its slow request fills in, not on the page before it', async () => {
  nodes.clear();
  edges.clear();
  calls.length = 0;
  decisions.clear();
  await pms.goto(`${origin}/pms-late`);
  expect((await run()).outcome).toBe('REACHED');
  expect(await pms.locator('h1').textContent()).toBe('E');
  expect(edges.size).toBe(1);
  expect(calls.filter((kind) => kind === 'JUDGE')).toHaveLength(1);
  expect([...decisions.values()].find((item) => item.kind === 'JUDGE')?.answer).toBe('VALID');
}, 30_000);

test('a click is judged on the screen that requests to a second origin, one after another, fill in', async () => {
  nodes.clear();
  edges.clear();
  calls.length = 0;
  decisions.clear();
  await pms.goto(`${origin}/pms-cross`);
  expect((await run()).outcome).toBe('REACHED');
  expect(await pms.locator('h1').textContent()).toBe('E');
  expect(edges.size).toBe(1);
  expect(calls.filter((kind) => kind === 'JUDGE')).toHaveLength(1);
}, 30_000);
