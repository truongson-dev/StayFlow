import { expect, it } from 'vitest';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { fixturePassword, mailCode, required, resetFixturePassword } from './live-fixtures';

// Built login UI against disposable backend + real OTP mail. No shift or operational actions.
it.skipIf(!process.env.FE_HEADLESS_LIVE_URL).each([
  { role: 'STAFF', email: 'thu.tran@songhan.diid.vn' },
  { role: 'OWNER', email: 'tung.nguyen@songhan.diid.vn' },
])(
  'extension unified login resolves $role with six-character password after OTP without a role selector',
  async ({ role, email }) => {
    const extension = resolve('app/extension/.output/chrome-mv3');
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      viewport: { width: 390, height: 844 },
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
    });
    try {
      await resetFixturePassword({ email }, 'abc123');
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const page = await context.newPage();
      let requestBody: Record<string, unknown> | null = null;
      // Only adapt the build's fixture origin; credentials/OTP and identity come from the real backend.
      await page.route('http://localhost:18763/**', async (route) => {
        if (route.request().url().endsWith('/otp/request')) requestBody = route.request().postDataJSON();
        const url = route.request().url().replace('http://localhost:18763', required('FE_HEADLESS_LIVE_URL'));
        const response = await route.fetch({ url });
        await route.fulfill({ response });
      });
      await page.goto('chrome-extension://' + new URL(worker.url()).host + '/sidepanel.html');
      await page.getByLabel('Email', { exact: true }).fill(email);
      expect(await page.getByRole('button', { name: 'Nhân viên', exact: true }).count()).toBe(0);
      expect(await page.getByRole('button', { name: 'Chủ cơ sở', exact: true }).count()).toBe(0);
      await page.locator('#login-password').fill('abc123');
      await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await page.getByLabel('Mã xác minh', { exact: true }).waitFor();
      // The entrance sends no role and no hotel type: the backend resolves the email to its Owner or Staff role.
      expect(Object.keys(requestBody ?? {}).sort()).toEqual(['email', 'password']);
      await page.getByLabel('Mã xác minh', { exact: true }).fill(await mailCode(email));
      const identityResponse = page.waitForResponse(
        (response) => response.url().endsWith('/api/authentication/me') && response.status() === 200,
      );
      await page.getByRole('button', { name: 'Xác minh', exact: true }).click();
      const identity = await (await identityResponse).json();
      expect(identity.type).toBe(role);
    } finally {
      for (const page of context.pages()) await page.unrouteAll({ behavior: 'wait' });
      await context.close();
      await resetFixturePassword({ email }, fixturePassword);
    }
  },
  60000,
);
