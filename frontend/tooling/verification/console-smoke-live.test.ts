import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startNextHost } from './server-host.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { clearMailFor, mailCode, required, resetFixturePassword, fixturePassword } from './live-fixtures';
import { startPwaGateway } from './pwa-host';

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'Console: unified hotel entrance resolves six-character password owner login and hotel navigation against real backend',
  async () => {
    // Hotel B and its owner are separate from the PWA suite's hotel A/manager.
    const directory = resolve('test-results/ci/console');
    await mkdir(directory, { recursive: true });
    const host = await startNextHost('console', { readyPath: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/login` });
    const gateway = await startPwaGateway(host.port, required('FE_HEADLESS_LIVE_URL'), { guest: false });
    const address = gateway.address();
    if (!address || typeof address === 'string') throw new Error('Missing Console gateway');
    const origin = `http://127.0.0.1:${address.port}${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}`;
    const browser = await chromium.launch(browserOptions());
    const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1536, height: 1024 } });
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    let passed = false;
    try {
      await expect
        .poll(
          async () => {
            try {
              return (await fetch(`${origin}/login`)).status;
            } catch {
              return 0;
            }
          },
          { timeout: 30000 },
        )
        .toBe(200);
      await resetFixturePassword({ email: 'mai.tran@annhien.diid.vn' }, 'abc123');
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.name));
      await page.goto(`${origin}/owner/rooms`);
      // One hotel entrance resolves the account on the backend; the UI asks for no role.
      const loginRequests: Record<string, unknown>[] = [];
      page.on('request', (request) => {
        if (new URL(request.url()).pathname.endsWith('/api/authentication/otp/request')) {
          loginRequests.push(request.postDataJSON() as Record<string, unknown>);
        }
      });
      expect(await page.getByRole('link', { name: 'Đăng nhập nhân viên', exact: true }).count()).toBe(0);
      // Owner signs in with password, then the six-digit code from the disposable mail sink.
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).waitFor();
      await clearMailFor('mai.tran@annhien.diid.vn');
      await page.getByLabel('Email', { exact: false }).fill('mai.tran@annhien.diid.vn');
      await page.getByLabel('Mật khẩu', { exact: true }).fill('abc123');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('#console-code').waitFor();
      expect(loginRequests).toHaveLength(1);
      expect(loginRequests[0]?.type).toBe('OWNER');
      await page.locator('#console-code').fill(await mailCode('mai.tran@annhien.diid.vn'));
      await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await page.getByRole('navigation').getByRole('button', { name: 'Phòng', exact: true }).waitFor();
      await page.getByText('An Nhiên Riverside', { exact: true }).first().waitFor();
      const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
      const skipped = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          new URL(response.url()).pathname.endsWith('/api/authentication/me/onboarding/CONSOLE'),
      );
      await guide.getByRole('button', { name: 'Bỏ qua hướng dẫn', exact: true }).click();
      expect((await skipped).status()).toBe(204);
      await expect.poll(() => guide.count()).toBe(0);
      await page.getByRole('navigation').getByRole('button', { name: 'Phòng', exact: true }).click();
      await page.getByText('101', { exact: true }).first().waitFor();
      await page.reload();
      await page.getByRole('navigation').getByRole('button', { name: 'Phòng', exact: true }).waitFor();
      await expect.poll(() => guide.count()).toBe(0);
      expect(await page.getByRole('navigation').getByRole('button', { name: 'Agency', exact: true }).count()).toBe(0);
      expect(await page.getByText('Sông Hàn Boutique', { exact: true }).count()).toBe(0);
      expect(errors).toEqual([]);
      passed = true;
    } finally {
      await context.tracing.stop(passed ? {} : { path: resolve(directory, 'trace.zip') });
      await browser.close();
      await host.stop();
      gateway.closeAllConnections();
      await new Promise<void>((done) => gateway.close(() => done()));
      await resetFixturePassword({ email: 'mai.tran@annhien.diid.vn' }, fixturePassword);
    }
  },
  120000,
);
