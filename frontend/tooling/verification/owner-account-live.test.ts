import { cleanupAll } from './cleanup.mjs';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';
import { startPwaGateway } from './pwa-host';
import {
  clearMailFor,
  fixtureEmails,
  fixturePassword,
  mailCode,
  required,
  resetFixturePassword,
  runtime,
  signInWithMailOtp,
} from './live-fixtures';

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'Admin reset mail reaches the Owner and the real link changes credentials without suspending the hotel',
  async () => {
    const email = fixtureEmails.b.owner;
    const admin = runtime('b');
    const owner = runtime('b');
    const { origin: hostOrigin, stop } = await startConsoleHost();
    const gateway = await startPwaGateway(Number(new URL(hostOrigin).port), required('FE_HEADLESS_LIVE_URL'), {
      guest: false,
    });
    const address = gateway.address();
    if (!address || typeof address === 'string') throw new Error('Missing Console gateway');
    const origin = `http://127.0.0.1:${address.port}`;
    const browser = await chromium.launch(browserOptions());
    try {
      await signInWithMailOtp(admin.signIn, {
        type: 'ADMIN',
        email: 'duy.hoang@ops.diid.vn',
        password: fixturePassword,
      });
      await owner.login('owner');
      const previous = owner.sessionStore.getState().session;
      if (!previous) throw new Error('Missing Owner session');
      const page = await browser.newPage({ locale: 'vi-VN', viewport: { width: 1440, height: 1000 } });
      await rememberConsoleSession(page, origin, admin.sessionStore.getState().session);
      await clearMailFor(email);
      await page.goto(`${origin}/admin/clients`);
      const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
      const skipped = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          new URL(response.url()).pathname.endsWith('/api/authentication/me/onboarding/CONSOLE'),
      );
      await guide.getByRole('button', { name: 'Bỏ qua hướng dẫn', exact: true }).click();
      expect((await skipped).status()).toBe(204);
      await expect.poll(() => guide.count()).toBe(0);
      // Stay in the signed-in client; the initial-session fixture must not overwrite rotated tokens on reload.
      await page.getByRole('button', { name: 'An Nhiên Riverside', exact: true }).click();
      const detail = page.getByRole('dialog', { name: 'Chi tiết khách sạn', exact: true });
      const changeAvailability = async (name: string) => {
        await detail.getByRole('button', { name: /^Thao tác cho / }).click();
        await page.getByRole('menuitem', { name, exact: true }).click();
      };
      await page.getByRole('button', { name: 'Reset mật khẩu', exact: true }).click();
      let link: URL | undefined;
      await expect
        .poll(
          async () => {
            const inbox = z
              .object({
                messages: z.array(z.object({ ID: z.string(), To: z.array(z.object({ Address: z.string() })) })),
              })
              .parse(await (await fetch(`${required('FE_HEADLESS_MAIL_URL')}/api/v1/messages`)).json());
            for (const entry of inbox.messages.filter((m) => m.To.some((to) => to.Address === email))) {
              const body = z
                .object({ Text: z.string() })
                .parse(await (await fetch(`${required('FE_HEADLESS_MAIL_URL')}/api/v1/message/${entry.ID}`)).json());
              const candidate = body.Text.match(/https?:\/\/[^\s]+#token=[A-Za-z0-9_-]{43}/)?.[0];
              if (candidate) {
                link = new URL(candidate);
                return true;
              }
            }
            return false;
          },
          { timeout: 15000 },
        )
        .toBe(true);
      if (!link) throw new Error('Reset link was not delivered');
      expect(link.pathname.endsWith('/reset-password')).toBe(true);
      // Replace only the fixture public origin with this run's isolated browser gateway.
      const customer = await browser.newPage({ locale: 'vi-VN' });
      await customer.goto(`${origin}${link.pathname}${link.hash}`);
      await customer.getByLabel('Mật khẩu mới', { exact: true }).fill('OwnerReset123');
      await customer.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('OwnerReset123');
      await customer.getByRole('button', { name: 'Lưu mật khẩu mới', exact: true }).click();
      await customer.getByRole('heading', { name: 'Đã đổi mật khẩu', exact: true }).waitFor();
      const oldSessionStatus = async () =>
        (
          await fetch(`${required('FE_HEADLESS_LIVE_URL')}/api/authentication/me`, {
            headers: { Authorization: `Bearer ${previous.accessToken}` },
          })
        ).status;
      expect(await oldSessionStatus()).toBe(401);
      await clearMailFor(email);
      await customer.getByRole('button', { name: 'Quay lại đăng nhập', exact: true }).click();
      await customer.getByLabel('Email', { exact: true }).fill(email);
      await customer.getByLabel('Mật khẩu', { exact: true }).fill('OwnerReset123');
      await customer.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await customer.locator('#console-code').fill(await mailCode(email));
      await customer.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await customer.getByRole('navigation').getByRole('button', { name: 'Phòng', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Khóa tài khoản chủ', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByText('Tài khoản đã bị khóa', { exact: true }).waitFor();
      const hotel = await admin.client.request(
        '/api/property/accommodations/dev-hotel-b',
        z.object({ status: z.string() }),
      );
      expect(hotel.ok && hotel.data.status === 'active').toBe(true);
      await page.getByRole('button', { name: 'Mở khóa tài khoản chủ', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await page.getByText('Tài khoản đang hoạt động', { exact: true }).waitFor();
      expect(await oldSessionStatus()).toBe(401);
      const staff = runtime('b');
      await staff.login('receptionist');
      const staffSession = staff.sessionStore.getState().session;
      if (!staffSession) throw new Error('Missing Staff session');
      const staffStatus = async () =>
        (
          await fetch(`${required('FE_HEADLESS_LIVE_URL')}/api/authentication/me`, {
            headers: { Authorization: `Bearer ${staffSession.accessToken}` },
          })
        ).status;
      await clearMailFor('duy.hoang@ops.diid.vn');
      const firstSuspensionStarted = Date.now();
      await changeAvailability('Tạm ngưng khách sạn');
      await page.getByRole('button', { name: 'Gửi mã xác nhận', exact: true }).click();
      await page.getByLabel('Mã xác nhận', { exact: true }).fill(await mailCode('duy.hoang@ops.diid.vn'));
      await page.getByRole('button', { name: 'Xác nhận tạm ngưng', exact: true }).click();
      await detail.getByText('Tạm ngưng', { exact: true }).waitFor();
      expect(await staffStatus()).toBe(401);
      await changeAvailability('Mở lại khách sạn');
      await page.getByRole('button', { name: 'Xác nhận mở lại', exact: true }).click();
      await detail.getByText('Đang hoạt động', { exact: true }).waitFor();
      expect(await staffStatus()).toBe(200);
      // Remove delivered messages only: do not reset the database cooldown between hotels.
      expect((await fetch(`${required('FE_HEADLESS_MAIL_URL')}/api/v1/messages`, { method: 'DELETE' })).ok).toBe(true);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Sông Hàn Boutique', exact: true }).click();
      await changeAvailability('Tạm ngưng khách sạn');
      const challengeResponse = page.waitForResponse((response) =>
        response.url().endsWith('/dev-hotel-a/suspend/challenge'),
      );
      await page.getByRole('button', { name: 'Gửi mã xác nhận', exact: true }).click();
      const oldProof = z.object({ challengeId: z.string() }).parse(await (await challengeResponse).json());
      const oldCode = await mailCode('duy.hoang@ops.diid.vn');
      await page.getByLabel('Mã xác nhận', { exact: true }).fill(await mailCode('duy.hoang@ops.diid.vn'));
      expect(Date.now() - firstSuspensionStarted).toBeLessThan(60000);
      const resend = page.getByRole('button', { name: /^Gửi lại mã/ });
      await expect.poll(() => resend.textContent()).toMatch(/^Gửi lại mã sau \d+s$/);
      // The wait never locks the button: a press during it only says when the next code can be sent.
      expect(await resend.isEnabled()).toBe(true);
      let challengesDuringWait = 0;
      const countChallenge = (request: { url(): string }) => {
        if (request.url().endsWith('/dev-hotel-a/suspend/challenge')) challengesDuringWait++;
      };
      page.on('request', countChallenge);
      await resend.click();
      await page.getByText(/^Gửi lại sau \d+ giây$/).waitFor();
      // Real server cooldown: no fixture time/database adjustment and no browser clock shortcut.
      await expect.poll(() => resend.textContent(), { timeout: 65000, interval: 1000 }).toBe('Gửi lại mã');
      page.off('request', countChallenge);
      expect(challengesDuringWait).toBe(0);
      expect((await fetch(`${required('FE_HEADLESS_MAIL_URL')}/api/v1/messages`, { method: 'DELETE' })).ok).toBe(true);
      const resentResponse = page.waitForResponse((response) =>
        response.url().endsWith('/dev-hotel-a/suspend/challenge'),
      );
      await resend.click();
      const newProof = z.object({ challengeId: z.string() }).parse(await (await resentResponse).json());
      expect(newProof.challengeId).not.toBe(oldProof.challengeId);
      expect(await page.getByLabel('Mã xác nhận', { exact: true }).inputValue()).toBe('');
      const obsolete = await fetch(
        `${required('FE_HEADLESS_LIVE_URL')}/api/property/accommodations/dev-hotel-a/suspend`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${admin.sessionStore.getState().session?.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ...oldProof, code: oldCode }),
        },
      );
      expect(obsolete.status).toBe(401);
      await page.getByLabel('Mã xác nhận', { exact: true }).fill(await mailCode('duy.hoang@ops.diid.vn'));
      await page.getByRole('button', { name: 'Xác nhận tạm ngưng', exact: true }).click();
      await changeAvailability('Mở lại khách sạn');
      await page.getByRole('button', { name: 'Xác nhận mở lại', exact: true }).click();
      await detail.getByText('Đang hoạt động', { exact: true }).waitFor();
      staff.queryClient.clear();
    } finally {
      await cleanupAll(
        () => browser.close(),
        stop,
        () => {
          gateway.closeAllConnections();
          return new Promise<void>((done) => gateway.close(() => done()));
        },
        () => resetFixturePassword({ email }, fixturePassword),
        () => admin.queryClient.clear(),
        () => owner.queryClient.clear(),
      );
    }
  },
  120000,
);
