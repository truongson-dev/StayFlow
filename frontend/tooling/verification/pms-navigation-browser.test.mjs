/* global chrome, document, setInterval, clearInterval */
import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium } from 'playwright';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { navigationCursor } from '../../app/extension/src/shared/platform/pms-navigation/navigation-cursor.ts';
import { buildPmsPlaywrightRuntime, pmsPlaywrightAssets } from '../build/pms-playwright-runtime.mjs';

let directory, context, server, page, worker, tabId;
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'stayflow-pms-navigation-'));
  await writeFile(
    join(directory, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: 'PMS navigation bridge verification',
      version: '1.0',
      permissions: ['scripting', 'tabs'],
      host_permissions: ['http://127.0.0.1/*'],
      background: { service_worker: 'worker.js' },
    }),
  );
  await writeFile(join(directory, 'worker.js'), 'chrome.runtime.onInstalled.addListener(() => {});');
  await writeFile(join(directory, 'runtime.js'), buildPmsPlaywrightRuntime());
  await writeFile(join(directory, 'cursor.js'), `(${navigationCursor.toString()})();`);
  server = createServer((_request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(
      '<html><body><h1>PMS</h1><button id="open">Đặt phòng</button><div id="result"></div><script>document.querySelector("button").onclick=()=>document.querySelector("#result").textContent="Danh sách đặt phòng";</script></body></html>',
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context = await chromium.launchPersistentContext(join(directory, 'profile'), {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${directory}`, `--load-extension=${directory}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'http://127.0.0.1/*' }))[0].id);
}, 30_000);

afterAll(async () => {
  await context?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function observe() {
  return worker.evaluate(async (id) => {
    await chrome.scripting.executeScript({ target: { tabId: id }, files: ['runtime.js'] });
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: id },
      func: () => {
        try {
          return globalThis.__stayflowPmsNavigationV1.snapshot(0);
        } catch (error) {
          return { bridgeError: error.message, stack: error.stack };
        }
      },
    });
    if (result.result?.bridgeError) throw new Error(result.result.stack);
    return result.result;
  }, tabId);
}
async function click(snapshot, ref) {
  return worker.evaluate(
    async ({ id, request }) => {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: id },
        args: [request],
        func: async (input) => {
          try {
            return await globalThis.__stayflowPmsNavigationV1.click(input);
          } catch (error) {
            return { error: error.message };
          }
        },
      });
      return result.result;
    },
    { id: tabId, request: { documentId: snapshot.documentId, revision: snapshot.revision, ref } },
  );
}

test('actual MV3 isolated-world Playwright snapshot selects and clicks a real ref', async () => {
  const snapshot = await observe();
  const target = snapshot.candidates.find((item) => item.name === 'Đặt phòng');
  expect(target.ref).toMatch(/^e\d+$/);
  expect(await page.evaluate(() => globalThis.__stayflowPmsNavigationV1)).toBeUndefined();
  expect(await click(snapshot, target.ref)).toEqual({ clicked: true });
  expect(await page.locator('#result').textContent()).toBe('Danh sách đặt phòng');
  expect((await click(snapshot, target.ref)).error).toBe('NAVIGATION_STALE_OBSERVATION');
});

test('new DOM element gets a different ref and old ref cannot click it', async () => {
  const before = await observe();
  const oldRef = before.candidates[0].ref;
  await page.evaluate(() => {
    const button = document.querySelector('button');
    button.replaceWith(button.cloneNode(true));
  });
  expect((await click(before, oldRef)).error).toBe('NAVIGATION_STALE_REF');
  const after = await observe();
  expect(after.candidates[0].ref).not.toBe(oldRef);
  expect((await click(after, oldRef)).error).toBe('NAVIGATION_UNKNOWN_REF');
});

test('changed action meaning and replaced observations invalidate pending decisions', async () => {
  const before = await observe();
  await page.locator('button').evaluate((button) => {
    button.textContent = 'Hủy đặt phòng';
  });
  expect((await click(before, before.candidates[0].ref)).error).toBe('NAVIGATION_TARGET_CHANGED');
  const after = await observe();
  await observe();
  expect((await click(after, after.candidates[0].ref)).error).toBe('NAVIGATION_STALE_OBSERVATION');
});

async function installCursor() {
  await worker.evaluate(async (id) => {
    await chrome.scripting.executeScript({ target: { tabId: id }, files: ['cursor.js'] });
  }, tabId);
}

test('ref executor reuses visible legacy motion without changing the ARIA fingerprint', async () => {
  await page.reload();
  await page.bringToFront();
  await installCursor();
  const before = await observe();
  const target = before.candidates.find((item) => item.name === 'Đặt phòng');
  const pending = click(before, target.ref);
  await expect.poll(() => page.locator('[data-stayflow-cursor]').count()).toBe(1);
  expect(await page.locator('[data-stayflow-cursor]').getAttribute('aria-hidden')).toBe('true');
  expect(await page.locator('#result').textContent()).toBe('');
  expect(await pending).toEqual({ clicked: true });
  // Remove the fixture's application change. Only the cursor is now different.
  await page.locator('#result').evaluate((element) => {
    element.textContent = '';
  });
  expect((await observe()).tree).toEqual(before.tree);
  await worker.evaluate(async (id) => {
    await chrome.scripting.executeScript({
      target: { tabId: id },
      func: () => globalThis.__stayflowPmsNavigationV1.cancel(),
    });
  }, tabId);
  await expect.poll(() => page.locator('[data-stayflow-cursor]').count()).toBe(0);
});

test('changing a target during cursor flight prevents the pending click', async () => {
  await page.reload();
  await page.bringToFront();
  await installCursor();
  const before = await observe();
  const pending = click(before, before.candidates[0].ref);
  await expect.poll(() => page.locator('[data-stayflow-cursor]').count()).toBe(1);
  await page.locator('button').evaluate((element) => {
    element.textContent = 'Xóa đặt phòng';
  });
  expect((await pending).error).toBe('NAVIGATION_TARGET_CHANGED');
  expect(await page.locator('#result').textContent()).toBe('');
});

test('cancelling during cursor flight removes the overlay and prevents the click', async () => {
  await page.reload();
  await page.bringToFront();
  await installCursor();
  const before = await observe();
  const pending = click(before, before.candidates[0].ref);
  await expect.poll(() => page.locator('[data-stayflow-cursor]').count()).toBe(1);
  await worker.evaluate(async (id) => {
    await chrome.scripting.executeScript({
      target: { tabId: id },
      func: () => globalThis.__stayflowPmsNavigationV1.cancel(),
    });
  }, tabId);
  expect((await pending).error).toBe('NAVIGATION_STALE_OBSERVATION');
  expect(await page.locator('#result').textContent()).toBe('');
  await expect.poll(() => page.locator('[data-stayflow-cursor]').count()).toBe(0);
});

test('text-only pointer controls retain their ref, label and observed pointer affordance', async () => {
  await page.reload();
  await page.evaluate(() => {
    const menu = document.createElement('a');
    menu.textContent = 'Giao dịch';
    menu.style.cursor = 'pointer';
    menu.style.display = 'block';
    menu.onclick = () => {
      document.querySelector('#result').textContent = 'Menu opened';
    };
    const wrapper = document.createElement('div');
    wrapper.append(menu);
    document.body.append(wrapper);
  });
  const snapshot = await observe();
  const target = snapshot.candidates.find((item) => item.text === 'Giao dịch');
  expect(target).toMatchObject({ role: 'generic', name: '', text: 'Giao dịch' });
  expect(JSON.stringify(snapshot.tree)).toContain('"cursor":"pointer"');
  expect(await click(snapshot, target.ref)).toEqual({ clicked: true });
  expect(await page.locator('#result').textContent()).toBe('Menu opened');
});

test('settling tolerates CSS animation but waits for changing ARIA evidence', async () => {
  await page.reload();
  await observe();
  const started = Date.now();
  await page.evaluate(() => {
    let value = 0;
    const animation = setInterval(() => {
      document.body.className = `pulse-${value++}`;
    }, 20);
    const loading = setInterval(() => {
      document.querySelector('#result').textContent = `Loading ${value}`;
    }, 40);
    setTimeout(() => {
      clearInterval(loading);
      document.querySelector('#result').textContent = 'Ready';
    }, 700);
    setTimeout(() => clearInterval(animation), 3000);
  });
  const ready = await worker.evaluate(async (id) => {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: id },
      func: async () => {
        await globalThis.__stayflowPmsNavigationV1.settle(0);
        return document.querySelector('#result').textContent;
      },
    });
    return result.result;
  }, tabId);
  expect(ready).toBe('Ready');
  expect(Date.now() - started).toBeGreaterThanOrEqual(700);
});

test('settling waits for a top frame that shows nothing to render', async () => {
  await page.reload();
  await observe();
  await page.evaluate(() => {
    // A single-page PMS boots on an empty body, then renders (or sends a signed-out tab to its login page).
    const shown = document.body.innerHTML;
    document.body.innerHTML = '';
    setTimeout(() => {
      document.body.innerHTML = shown;
    }, 900);
  });
  const started = Date.now();
  const heading = await worker.evaluate(async (id) => {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: id },
      func: async () => {
        await globalThis.__stayflowPmsNavigationV1.settle(0);
        return document.querySelector('h1')?.textContent ?? null;
      },
    });
    return result.result;
  }, tabId);
  expect(heading).toBe('PMS');
  expect(Date.now() - started).toBeGreaterThanOrEqual(900);
});

test('clickable table rows retain observed refs and row evidence without promoting inert rows', async () => {
  await page.reload();
  await page.evaluate(() => {
    const table = document.createElement('table');
    table.innerHTML =
      '<tbody><tr><td>Summary only</td></tr><tr style="cursor:pointer"><td>Customer profile</td></tr></tbody>';
    table.rows[1].onclick = () => {
      document.querySelector('#result').textContent = 'Customer detail';
    };
    document.body.append(table);
  });
  const before = await observe();
  const row = before.candidates.find((item) => item.role === 'row');
  expect(row).toMatchObject({ text: 'Customer profile' });
  expect(before.candidates.filter((item) => item.role === 'row')).toHaveLength(1);
  expect(await click(before, row.ref)).toEqual({ clicked: true });
  expect(await page.locator('#result').textContent()).toBe('Customer detail');
});

test('row refs activate the hit cell in a delegated grid without changing the approved ref', async () => {
  await page.setContent(
    '<table style="width:400px"><tbody><tr style="cursor:pointer;height:60px"><td>Existing guest</td></tr></tbody></table><div id="opened"></div>',
  );
  await page.evaluate(() => {
    document.querySelector('table').addEventListener('click', (event) => {
      if (event.target.tagName === 'TD') document.querySelector('#opened').textContent = 'Guest detail';
    });
  });
  const snapshot = await observe();
  const row = snapshot.candidates.find((item) => item.role === 'row');
  expect(row).toBeDefined();
  expect(await click(snapshot, row.ref)).toEqual({ clicked: true });
  expect(await page.locator('#opened').textContent()).toBe('Guest detail');
});

test('row approval cannot activate an independent nested button at its center', async () => {
  await page.setContent(
    '<table style="width:400px"><tbody><tr style="cursor:pointer;height:60px"><td><button style="width:100%;height:60px">Delete guest</button></td></tr></tbody></table><div id="deleted"></div>',
  );
  await page.evaluate(() => {
    document.querySelector('button').onclick = () => {
      document.querySelector('#deleted').textContent = 'deleted';
    };
  });
  const snapshot = await observe();
  const row = snapshot.candidates.find((item) => item.role === 'row');
  expect(row).toBeDefined();
  expect((await click(snapshot, row.ref)).error).toBe('NAVIGATION_TARGET_CHANGED');
  expect(await page.locator('#deleted').textContent()).toBe('');
});

test('bundled selector generator retains its full commercial distribution notice', () => {
  const notice = pmsPlaywrightAssets().find((asset) => asset.relativeDest === 'pms-selector-generator-LICENSE.txt');
  expect(notice.contents).toContain('The MIT License (MIT)');
  expect(notice.contents).toContain('Riki Fridrich');
  expect(notice.contents).toContain('permission notice shall be included');
});

test('generated CSS survives reload and keyed row sorting without positional selectors', async () => {
  await page.reload();
  const before = await observe();
  const selector = before.candidates.find((item) => item.name === 'Đặt phòng').selector;
  expect(selector).toEqual(['#open']);
  await page.reload();
  expect((await observe()).candidates.find((item) => item.name === 'Đặt phòng').selector).toEqual(selector);
  await page.evaluate(() => {
    document.body.innerHTML = `<table><tbody><tr data-record-id="alpha"><td>Alpha</td><td><button>Open</button></td></tr><tr data-record-id="beta"><td>Beta</td><td><button>Open</button></td></tr></tbody></table><output></output>`;
    for (const button of document.querySelectorAll('button'))
      button.onclick = () => {
        document.querySelector('output').textContent = button.closest('tr').getAttribute('data-record-id');
      };
  });
  const first = await observe();
  const target = first.candidates.filter((item) => item.role === 'button')[1];
  expect(target.selector.join(' ')).toContain('beta');
  expect(target.selector.join(' ')).not.toContain(':nth-');
  await page.evaluate(() => document.querySelector('tbody').prepend(document.querySelector('[data-record-id="beta"]')));
  const sorted = await observe();
  const next = sorted.candidates.filter((item) => item.role === 'button')[0];
  expect(next.selector).toEqual(target.selector);
  expect(await click(sorted, next.ref)).toEqual({ clicked: true });
  expect(await page.locator('output').textContent()).toBe('beta');
});

test('generated UUID IDs on controls and ancestors do not become persistent selectors', async () => {
  const selectors = [];
  for (const uuid of ['01234567-89ab-4cde-8f01-23456789abcd', 'abcdef01-2345-4678-9abc-def012345678']) {
    await page.reload();
    await page.evaluate((id) => {
      document.body.innerHTML = `<nav id="menu-${id}"><button id="${id}" name="history">History</button><button name="overview">Overview</button></nav><output></output>`;
      document.querySelector('[name="history"]').onclick = () => {
        document.querySelector('output').textContent = 'history';
      };
    }, uuid);
    const snapshot = await observe();
    const target = snapshot.candidates.find((item) => item.name === 'History');
    expect(target.selector).toBeTruthy();
    expect(target.selector.join(' ')).not.toMatch(/89ab|2345-4678/);
    selectors.push(target.selector);
    expect(await click(snapshot, target.ref)).toEqual({ clicked: true });
    expect(await page.locator('output').textContent()).toBe('history');
  }
  expect(selectors[0]).toEqual(selectors[1]);
});

test('positional and state-only targets stay live-only, and duplicated selectors fail closed', async () => {
  await page.reload();
  await page.evaluate(() => {
    document.body.innerHTML =
      '<div role="tablist"><button role="tab" aria-selected="true">Overview</button><button role="tab" aria-selected="false">History</button></div>';
  });
  const tabs = await observe();
  expect(tabs.candidates.filter((item) => item.role === 'tab').map((item) => item.selector)).toEqual([null, null]);
  await page.reload();
  const snapshot = await observe();
  await page.locator('#open').evaluate((element) => element.after(element.cloneNode(true)));
  expect((await click(snapshot, snapshot.candidates[0].ref)).error).toBe('NAVIGATION_TARGET_CHANGED');
  expect(await page.locator('#result').textContent()).toBe('');
});

test('CSS path crosses an open shadow root and keeps the selected document scope', async () => {
  await page.reload();
  await page.evaluate(() => {
    document.body.innerHTML = '<section id="customer-panel"></section><output></output>';
    const shadow = document.querySelector('section').attachShadow({ mode: 'open' });
    shadow.innerHTML = '<button data-testid="history">History</button>';
    shadow.querySelector('button').onclick = () => {
      document.querySelector('output').textContent = 'history';
    };
  });
  const snapshot = await observe();
  const target = snapshot.candidates.find((item) => item.name === 'History');
  expect(target.selector).toHaveLength(2);
  expect(target.selector[0]).toBe('#customer-panel');
  expect(await click(snapshot, target.ref)).toEqual({ clicked: true });
  expect(await page.locator('output').textContent()).toBe('history');
});
