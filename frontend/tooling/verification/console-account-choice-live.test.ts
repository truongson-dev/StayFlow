import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { unwrapApiResult } from '../../packages/shared/api/index';
import { browserOptions } from './browser-fixture';
import { startConsoleHost } from './console-host.mjs';
import { startPwaGateway } from './pwa-host';
import {
  clearMailFor,
  fixtureEmails,
  fixturePassword,
  mailCode,
  required,
  runtime,
  signInWithMailOtp,
} from './live-fixtures';

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'Console resolves shared credentials and signs into the selected Owner Agency or Staff identity with real OTP',
  async () => {
    const admin = runtime('b');
    await signInWithMailOtp(admin.signIn, { type: 'ADMIN', email: 'duy.hoang@ops.diid.vn', password: fixturePassword });
    const created = unwrapApiResult(
      await admin.client.request('/api/agency/organizations', z.object({ id: z.string() }), {
        method: 'POST',
        json: { name: 'Console choice fixture', email: fixtureEmails.b.owner, password: fixturePassword },
      }),
    );
    const { origin: hostOrigin, stop } = await startConsoleHost();
    const gateway = await startPwaGateway(Number(new URL(hostOrigin).port), required('FE_HEADLESS_LIVE_URL'), {
      guest: false,
    });
    const address = gateway.address();
    if (!address || typeof address === 'string') throw new Error('Missing Console gateway');
    const origin = `http://127.0.0.1:${address.port}`;
    const browser = await chromium.launch(browserOptions());
    try {
      for (const [email, label, type] of [
        [fixtureEmails.b.owner, 'Chủ khách sạn', 'OWNER'],
        [fixtureEmails.b.owner, 'Đại lý', 'AGENCY'],
        [fixtureEmails.b.manager, 'Nhân viên', 'STAFF'],
      ] as const) {
        // Organization contact details do not change a member's login identity.
        // Create another Agency account to exercise the same-email Staff choice.
        if (type === 'STAFF')
          unwrapApiResult(
            await admin.client.request('/api/agency/organizations', z.object({ id: z.string() }), {
              method: 'POST',
              json: { name: 'Console staff choice fixture', email, password: fixturePassword },
            }),
          );
        const context = await browser.newContext({ locale: 'vi-VN' });
        try {
          const page = await context.newPage();
          await clearMailFor(email);
          await page.goto(`${origin}/login`);
          await page.getByLabel('Email', { exact: true }).fill(email);
          await page.getByLabel('Mật khẩu', { exact: true }).fill(fixturePassword);
          const selection = page.waitForResponse((response) => response.url().endsWith('/console/accounts/resolve'));
          await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
          const choices = z
            .object({ roles: z.array(z.object({ type: z.string() })) })
            .parse(await (await selection).json());
          expect(choices.roles.map((role) => role.type)).toEqual(
            type === 'STAFF' ? ['AGENCY', 'STAFF'] : ['OWNER', 'AGENCY'],
          );
          // Choosing a tile sends the code for that role at once.
          const dialog = page.getByRole('dialog', { name: 'Chọn vai trò để vào', exact: true });
          await dialog.getByRole('button', { name: label, exact: true }).click();
          await page.locator('#console-code').fill(await mailCode(email));
          const identity = page.waitForResponse(
            (response) => response.url().endsWith('/api/authentication/me') && response.status() === 200,
          );
          await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
          const me = z
            .object({ type: z.string(), accommodationId: z.string().nullable() })
            .parse(await (await identity).json());
          expect(me.type).toBe(type);
          if (type === 'STAFF') expect(me.accommodationId).toBe('dev-hotel-b');
          await page.getByRole('navigation', { name: 'Điều hướng chính', exact: true }).waitFor();
        } finally {
          await context.close();
        }
      }
    } finally {
      await cleanupAll(
        () => browser.close(),
        stop,
        () => {
          gateway.closeAllConnections();
          return new Promise<void>((done) => gateway.close(() => done()));
        },
        async () =>
          unwrapApiResult(
            await admin.client.request(`/api/agency/organizations/${created.id}`, z.unknown(), {
              method: 'PUT',
              json: { name: 'Console choice fixture', email: 'console-choice-finished@example.test' },
            }),
          ),
        () => admin.queryClient.clear(),
      );
    }
  },
  120000,
);
