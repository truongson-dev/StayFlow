import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';

it.runIf(process.env.FE_SUBSCRIPTION_GATE_EXTENSION_BROWSER_TEST === '1')(
  'opens the configured Console base from the Owner plan gate, preserving the hotel handoff',
  async () => {
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ...browserOptions(),
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const now = new Date().toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      };
      await context.route('**/api/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/refresh')) return route.fulfill({ json: session });
        if (path === '/api/authentication/me')
          return route.fulfill({
            json: {
              type: 'OWNER',
              id: 'owner',
              accommodationId: null,
              email: 'owner@example.test',
              name: 'Owner',
              accommodationName: null,
              roomCode: null,
              roleCodes: [],
              permissionCodes: [],
              signedInAt: now,
            },
          });
        if (path === '/api/authorization/accommodations/hotel/me')
          return route.fulfill({
            json: {
              type: 'OWNER',
              id: 'owner',
              accommodationId: 'hotel',
              revision: null,
              roleCodes: [],
              permissionCodes: [],
              delegatablePermissionCodes: [],
              requiresWorkShiftCodes: [],
              subscriptionState: 'SUBSCRIPTION_REQUIRED',
            },
          });
        return route.fulfill({ json: {} });
      });
      // CI rewrites the API origin to the shard's private port; the Console fixture stays on its own origin.
      await context.route('http://localhost:18764/**', (route) => route.fulfill({ body: 'Console fixture' }));
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      const apiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;
      const key =
        'stayflow.session.v1.' +
        Array.from(JSON.stringify([apiOrigin, 'global']))
          .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
          .join('');
      await page.evaluate(
        async ({ key, session }) => {
          await globalThis.chrome.storage.local.set({
            [key]: JSON.stringify({
              version: 1,
              id: 'fixture-session',
              savedAt: Date.now(),
              session,
            }),
          });
        },
        { key, session },
      );
      await page.reload();
      const [consolePage] = await Promise.all([
        context.waitForEvent('page'),
        page.getByRole('button', { name: 'Chọn gói', exact: true }).click(),
      ]);
      await consolePage.waitForURL('http://localhost:18764/console/owner/subscriptions?accommodationId=hotel');
      expect(consolePage.url()).toBe('http://localhost:18764/console/owner/subscriptions?accommodationId=hotel');
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  },
  60_000,
);
