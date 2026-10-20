import { Buffer } from 'node:buffer';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';
import { guestIdentityFixture } from './guest-identity-fixture.mjs';
import { verifyAccessRefresh } from './access-refresh-scenario.mjs';
import { listenExtensionFixture } from './socket-relay.mjs';
import { cleanupAll } from './cleanup.mjs';

it.runIf(process.env.FE_ACCESS_REFRESH_EXTENSION_BROWSER_TEST === '1')(
  'Extension keeps an open dialog when the rights cannot be read again and never reads them on a timer',
  async () => {
    const origin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;
    const fixture = guestIdentityFixture();
    let handle;
    let reads = 0;
    let failing = false;
    await fixture.install({
      on() {},
      route: async (_, callback) => {
        handle = callback;
      },
    });
    const server = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks).toString();
      const request = {
        url: () => new URL(req.url, origin).href,
        method: () => req.method,
        postData: () => body || null,
        postDataJSON: () => JSON.parse(body),
      };
      if (new URL(req.url, origin).pathname === '/api/authorization/accommodations/hotel/me') {
        reads++;
        if (failing) {
          res.statusCode = 503;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ code: 'UNAVAILABLE' }));
          return;
        }
      }
      await handle({
        request: () => request,
        fulfill: async ({ json, status = 200 }) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(json === undefined ? '' : JSON.stringify(json));
        },
      });
    });
    await listenExtensionFixture(server, origin);
    let context;
    try {
      const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
      context = await chromium.launchPersistentContext('', {
        ...browserOptions(),
        channel: 'chromium',
        viewport: { width: 1058, height: 1487 },
        args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
      });
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const page = await context.newPage();
      await page.clock.install();
      page.on('pageerror', (error) => fixture.errors.push(error.message));
      await page.goto('chrome-extension://' + new URL(worker.url()).host + '/sidepanel.html');
      await page.evaluate(
        async ({ origin, session }) => {
          const key =
            'stayflow.session.v1.' +
            Array.from(JSON.stringify([origin, 'global']))
              .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
              .join('');
          await globalThis.chrome.storage.local.set({
            [key]: JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session }),
          });
        },
        { origin, session: fixture.session },
      );
      await page.reload();
      await verifyAccessRefresh({
        page,
        fixture,
        reports: fixture.reports,
        access: {
          reads: () => reads,
          fail: (on) => {
            failing = on;
          },
        },
        openStay: async () => {
          await page.getByRole('button', { name: 'Phòng 101', exact: true }).click();
          await page.getByText('Chi tiết lưu trú', { exact: true }).waitFor();
        },
      });
      expect(fixture.errors).toEqual([]);
      expect(fixture.unexpected).toEqual([]);
    } finally {
      await cleanupAll(
        () => context?.close(),
        () => new Promise((done) => server.close(done)),
      );
    }
  },
  120000,
);
