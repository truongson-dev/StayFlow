import { listenExtensionFixture } from './socket-relay.mjs';
import { createServer, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';

const fixtureApiOrigin = `http://localhost:${process.env.FE_EXTENSION_FIXTURE_PORT ?? '18763'}`;

// Build with WXT_API_BASE_URL=http://localhost:18763 and any unrelated Owner hotel configuration.
it.runIf(process.env.STAFF_GLOBAL_LOGIN_BROWSER_TEST === '1')(
  'logs into two Staff accommodations with one installed extension and restores the correct scope',
  async () => {
    const streams = new Set<ServerResponse>();
    const requests: Array<{ path: string; actor: string; body: Record<string, unknown> }> = [];
    const session = (actor: string) => ({
      status: 'AUTHENTICATED',
      accessToken: actor,
      refreshToken: actor,
      tokenType: 'Bearer',
      serverTime: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    const server = createServer(async (req, res) => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      const path = new URL(req.url!, fixtureApiOrigin).pathname;
      const actor = req.headers.authorization?.replace('Bearer ', '') ?? '';
      requests.push({ path, actor, body });
      const json = (data: unknown) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(data));
      };
      if (path.endsWith('/otp/request')) {
        json({ challengeId: String(body.email).startsWith('a@') ? 'a' : 'b' });
        return;
      }
      if (path.endsWith('/otp/verify')) {
        json(session(String(body.challengeId)));
        return;
      }
      if (path.endsWith('/refresh')) {
        json(session(String(body.token)));
        return;
      }
      if (path.endsWith('/sign-out')) {
        res.writeHead(204);
        res.end();
        return;
      }
      if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
      if (path === '/api/authentication/me') {
        json({
          type: 'STAFF',
          id: actor,
          accommodationId: `hotel-${actor}`,
          email: `${actor}@example.test`,
          name: `Staff ${actor}`,
          roleCodes: [],
          permissionCodes: [],
          accommodationName: null,
          roomCode: null,
        });
        return;
      }
      // Any request against another accommodation fails instead of silently accepting the old config.
      if (
        path.includes('/accommodations/') &&
        !path.includes(`/accommodations/hotel-${actor}/`) &&
        !path.endsWith(`/accommodations/hotel-${actor}`)
      ) {
        res.statusCode = 403;
        json({ message: 'Wrong accommodation' });
        return;
      }
      if (path.startsWith('/api/authorization/') && path.endsWith('/me')) {
        json({
          type: 'STAFF',
          id: actor,
          accommodationId: `hotel-${actor}`,
          revision: 1,
          roleCodes: [],
          permissionCodes: ['property.accommodation.read'],
          delegatablePermissionCodes: [],
        });
        return;
      }
      if (path === `/api/property/accommodations/hotel-${actor}`) {
        const now = new Date().toISOString();
        json({
          id: `hotel-${actor}`,
          ownerId: 'owner',
          name: `Hotel ${actor.toUpperCase()}`,
          code: actor,
          type: 'hotel',
          address: null,
          hotline: null,
          email: null,
          status: 'active',
          deletedAt: null,
          timeZone: 'Asia/Ho_Chi_Minh',
          pmsProfileId: 'EXTERNAL',
          createdAt: now,
          updatedAt: now,
        });
        return;
      }
      if (path.endsWith('/work-shifts/current')) {
        // This login/scope fixture reads the inbox, so both identities must be on duty.
        json({
          shift: {
            id: `shift-${actor}`,
            staffId: actor,
            accommodationId: `hotel-${actor}`,
            startedAt: new Date(Date.now() - 60_000).toISOString(),
            expectedEndAt: new Date(Date.now() + 3600_000).toISOString(),
            endedAt: null,
          },
          durationOptions: [4, 8, 12],
          serverTime: new Date().toISOString(),
        });
        return;
      }
      if (path.endsWith('/stream')) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(': connected\n\n');
        streams.add(res);
        req.on('close', () => streams.delete(res));
        return;
      }
      if (path.endsWith('/unread-count')) {
        json({ count: 0 });
        return;
      }
      if (path.endsWith('/notifications')) {
        json({ items: [], nextCursor: null });
        return;
      }
      res.statusCode = 404;
      json({ message: 'Fixture endpoint not provided' });
    });
    await listenExtensionFixture(server, fixtureApiOrigin);
    const extension = resolve(process.env.FE_CHECKIN_EXTENSION_PATH ?? 'app/extension/.output/chrome-mv3');
    const context = await chromium.launchPersistentContext('', {
      headless: true,
      channel: 'chromium',
      ...(process.env.FE_BROWSER_EXECUTABLE ? { executablePath: process.env.FE_BROWSER_EXECUTABLE } : {}),
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      let page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      for (const actor of ['a', 'b']) {
        await page.locator('#login-email').fill(`${actor}@example.test`);
        await page.locator('#login-password').fill('correct-password-123');
        await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
        await page.locator('#auth-code').fill('000042');
        await page.getByRole('button', { name: 'Xác minh', exact: true }).click();
        await page.getByText(`Hotel ${actor.toUpperCase()}`, { exact: true }).first().waitFor();
        await expect
          .poll(() => requests.some((value) => value.actor === actor && value.path.endsWith('/notifications')))
          .toBe(true);
        // Restore uses the same global persistence key and must fetch this identity's accommodation.
        await page.reload();
        await page.getByText(`Hotel ${actor.toUpperCase()}`, { exact: true }).first().waitFor();
        await page.close();
        page = await context.newPage();
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
        await page.getByText(`Hotel ${actor.toUpperCase()}`, { exact: true }).first().waitFor();
        // Reads outside this login-only fixture return 404; dismiss only that expected notice.
        const missingFixtureData = page.locator('[data-toast-layer] [data-state="open"]').filter({
          hasText: 'Không tìm thấy dữ liệu được yêu cầu.',
        });
        await missingFixtureData.getByRole('button', { name: 'Đóng', exact: true }).click();
        await expect.poll(() => missingFixtureData.count()).toBe(0);
        await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
        await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Đăng xuất', exact: true });
        await dialog.waitFor();
        expect(await dialog.evaluate((element) => element.matches(':modal'))).toBe(true);
        const signoutsBeforeCancel = requests.filter((value) => value.path.endsWith('/sign-out')).length;
        await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
        expect(requests.filter((value) => value.path.endsWith('/sign-out'))).toHaveLength(signoutsBeforeCancel);
        await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
        await dialog.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
        await page.locator('#login-email').waitFor();
      }
      expect(requests.filter((value) => value.path.endsWith('/otp/request')).map((value) => value.body)).toEqual([
        { email: 'a@example.test', password: 'correct-password-123' },
        { email: 'b@example.test', password: 'correct-password-123' },
      ]);
      expect(
        requests
          .filter((value) => value.path.includes('/accommodations/'))
          .every((value) => value.path.includes(`/accommodations/hotel-${value.actor}`)),
      ).toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      for (const stream of streams) stream.end();
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    }
  },
  90_000,
);
