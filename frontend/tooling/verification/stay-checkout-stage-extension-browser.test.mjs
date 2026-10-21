import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { cleanupAll } from './cleanup.mjs';
import { listenExtensionFixture } from './socket-relay.mjs';
import { checkStayCheckoutStageCards, stayCheckoutStageFixture } from './stay-checkout-stage-fixture.mjs';

it.runIf(process.env.FE_STAY_STAGE_BROWSER_TEST === '1')(
  'Extension room cards show server stages and refresh them on the existing poll',
  async () => {
    const fixture = stayCheckoutStageFixture();
    const origin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;
    let handle;
    await fixture.install({
      on() {},
      async route(_pattern, handler) {
        handle = handler;
      },
    });
    const server = createServer(async (request, response) => {
      response.setHeader('access-control-allow-origin', '*');
      response.setHeader('access-control-allow-headers', '*');
      response.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
      if (request.method === 'OPTIONS') {
        response.writeHead(204).end();
        return;
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = Buffer.concat(chunks).toString();
      await handle({
        request: () => ({
          url: () => `${origin}${request.url}`,
          method: () => request.method,
          postData: () => body,
          postDataJSON: () => JSON.parse(body),
        }),
        fulfill: async ({ json, status = 200 }) => {
          response.writeHead(status, { 'content-type': 'application/json' });
          response.end(json === undefined ? '' : JSON.stringify(json));
        },
      });
    });
    await listenExtensionFixture(server, origin);
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    let context;
    try {
      context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        ...browserOptions(),
        viewport: { width: 1000, height: 900 },
        args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
      });
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const page = await context.newPage();
      page.on('pageerror', (error) => fixture.errors.push(error.message));
      await page.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      const key =
        'stayflow.session.v1.' +
        Array.from(JSON.stringify([origin, 'global']))
          .map((char) => char.charCodeAt(0).toString(16).padStart(4, '0'))
          .join('');
      await page.evaluate(
        async ({ key, session }) =>
          globalThis.chrome.storage.local.set({
            [key]: JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session }),
          }),
        { key, session: fixture.session },
      );
      await page.clock.install();
      await page.reload();
      await page.getByRole('button', { name: 'Lưu trú', exact: true }).click();
      await checkStayCheckoutStageCards(page, fixture, 'extension');
      expect(fixture.errors).toEqual([]);
      expect(fixture.unexpected).toEqual([]);
    } finally {
      await cleanupAll(
        () => context?.close(),
        () =>
          new Promise((done) => {
            server.closeAllConnections();
            server.close(done);
          }),
      );
    }
  },
  60_000,
);
