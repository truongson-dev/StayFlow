import { cleanupAll } from './cleanup.mjs';
import { staffDutyFixture, staffAccessFixture } from './staff-duty-fixture.mjs';
import { chromium } from 'playwright';
import { it, expect } from 'vitest';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
import { rememberConsoleSession, startConsoleHost } from './console-host.mjs';

/*
 * Settings open as readable values, with explicit permission-aware editing. Editing keeps each label beside or above its control,
 * blocks section switches for dirty drafts, closes pristine editors, and cancels back to saved values. Grouped fields remain readable
 * at desktop and 320/390px; no-op readers never get disabled forms or edit actions.
 */
it.runIf(process.env.FE_HOTEL_SETTINGS_BROWSER_TEST === '1')(
  'Console settings support readable sections and explicit permission-aware editing without overflow',
  async () => {
    const { origin, stop } = await startConsoleHost();
    let browser;
    let releasePolicies;
    try {
      browser = await chromium.launch(browserOptions());
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'vi-VN' });
      const errors = [],
        unanswered = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const now = new Date().toISOString(),
        later = new Date(Date.now() + 172800000).toISOString();
      const session = {
        status: 'AUTHENTICATED',
        accessToken: 'fixture-access',
        refreshToken: 'fixture-refresh',
        tokenType: 'Bearer',
        serverTime: now,
        expiresAt: later,
      };
      const identity = {
        type: 'STAFF',
        id: 'staff',
        accommodationId: 'hotel',
        email: 'fixture@example.test',
        name: 'Manager',
        accommodationName: null,
        roomCode: null,
        roleCodes: ['receptionist'],
        permissionCodes: [
          'property.accommodation.read',
          'property.accommodation.update',
          'configuration.business_policy.read',
          'configuration.business_policy.create',
          'configuration.business_policy.update',
        ],
      };
      // The backend defaults of every policy the Console edits (`task.sla` keeps its Mobile/Extension editor).
      const policies = {
        'task.sla': { reminderMinutes: 15, escalationMinutes: 30 },
        'stay.check_in_out': { checkIn: '14:00', checkOut: '12:00' },
        'stay.overnight': { start: '22:00', end: '12:00' },
        'stay.surcharge': {
          earlyCheckInPerHour: 100000,
          lateCheckOutPerHour: 100000,
          graceMinutes: 15,
          roundingBlockMinutes: 30,
          halfDayAfterHours: 3,
          fullDayAfterHours: 6,
          extensionRequiredAfterHours: 24,
          halfDayPercent: 50,
          fullDayPercent: 100,
          autoApplyToFolio: false,
        },
        'booking.hold': { holdMinutes: 30 },
        'booking.deposit': { enabled: true, percent: 25 },
        'tax.vat': { enabled: true, percent: 8 },
        'finance.cash_shift_mode': { mode: 'OFF', businessDayClosesAt: '06:00' },
        'einvoice.config': {
          issueMode: 'MANUAL_DRAFT',
          provider: null,
          providerMode: 'SANDBOX',
          sellerName: '',
          sellerTaxCode: '',
          sellerAddress: '',
          sellerPhone: '',
          sellerEmail: '',
          sellerBankAccount: '',
          sellerBankName: '',
          serial: '',
          template: '',
        },
        'guest.identity_retention': { purgeAfterCheckoutHours: 24, unusedDeclarationDays: 7 },
      };
      // Hotel metadata and business policies are independent reads. Keep policies pending to exercise readiness.
      const policiesReady = new Promise((resolve) => {
        releasePolicies = resolve;
      });
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (path.endsWith('/refresh')) return json({ status: 'AUTHENTICATED', ...session });
        if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
        if (path === '/api/authentication/me') return json(identity);
        if (path === '/api/staff/accommodations/hotel/work-shifts/current')
          return json(staffDutyFixture(identity, now, later));
        if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
        if (path === '/api/property/accommodations/hotel')
          return json({
            id: 'hotel',
            ownerId: 'owner',
            name: 'Fixture Hotel',
            code: 'HOTEL',
            type: 'hotel',
            address: '12 Trần Phú, Đà Nẵng',
            hotline: '0236 3888 999',
            email: 'hotel@example.test',
            status: 'active',
            deletedAt: null,
            timeZone: 'Asia/Ho_Chi_Minh',
            pmsProfileId: 'StayFlow',
            createdAt: now,
            updatedAt: now,
          });
        if (path === '/api/configuration/accommodations/hotel/business-policies') {
          await policiesReady;
          return json(
            Object.entries(policies).map(([key, value]) => ({
              id: null,
              accommodationId: 'hotel',
              key,
              stored: key === 'tax.vat',
              source: key === 'tax.vat' ? 'STORED' : 'DEFAULT',
              enabled: null,
              value,
              createdAt: null,
              updatedAt: null,
            })),
          );
        }
        unanswered.push(path);
        return json({ code: 'FIXTURE_NOT_FOUND', message: path }, 404);
      });
      await rememberConsoleSession(page, origin, session);
      await page.goto(`${origin}/hotel/settings`);
      const main = page.getByRole('main');
      const navigation = main.getByRole('navigation', { name: 'Danh mục cài đặt', exact: true });
      const sections = main.locator('[data-hotel-setting]');
      const information = main.locator('[data-hotel-setting="information"]');
      // Hotel metadata remains readable while the independent policy request is still pending.
      await information.getByRole('heading', { name: 'Thông tin khách sạn', exact: true }).waitFor();
      expect(await page.getByRole('button', { name: 'Mở menu', exact: true }).count()).toBe(0);
      await main.getByText('Đang tải cấu hình nghiệp vụ…', { exact: true }).waitFor();
      expect(await sections.count()).toBe(1);
      releasePolicies();
      await expect.poll(() => sections.count()).toBeGreaterThanOrEqual(10);
      expect(await sections.getByRole('textbox').count()).toBe(0);
      expect(await sections.locator('dl').count()).toBeGreaterThan(10);
      const directory = resolve('test-results/hotel-settings-browser');
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: resolve(directory, 'console-hotel-settings-read-1280.png') });
      const openSection = async (title) => {
        const link = navigation.getByRole('link', { name: title, exact: true, includeHidden: true });
        const linksId = await link.locator('..').getAttribute('id');
        const group = navigation.locator(`button[aria-controls="${linksId}"]`);
        if (
          (await group.getAttribute('aria-current')) !== 'page' ||
          (await group.getAttribute('aria-expanded')) !== 'true'
        )
          await group.click();
        await link.click();
      };
      await openSection('Thuế VAT');
      const vat = main.locator('[data-hotel-setting="tax.vat"]');
      expect(await vat.getByText('Đã tùy chỉnh', { exact: true }).count()).toBe(1);
      const badgeGeometry = await vat.evaluate((root) => {
        const title = root.querySelector('h2').getBoundingClientRect();
        const badge = root.querySelector('[data-source="customized"]').getBoundingClientRect();
        return {
          badgeStart: badge.left,
          titleEnd: title.right,
          centerDelta: Math.abs(badge.y + badge.height / 2 - title.y - title.height / 2),
        };
      });
      expect(badgeGeometry.badgeStart).toBeGreaterThan(badgeGeometry.titleEnd);
      expect(badgeGeometry.centerDelta).toBeLessThanOrEqual(2);
      expect(await main.locator('[data-source="default"]:visible').count()).toBeGreaterThan(0);
      // Opening another group leaves the existing sidebar group expanded.
      expect(
        await navigation.getByRole('button', { name: 'Thông tin chung', exact: true }).getAttribute('aria-expanded'),
      ).toBe('true');
      await vat.getByRole('button', { name: 'Giải thích: Thuế VAT', exact: true }).hover();
      await page.getByRole('tooltip').waitFor();
      expect((await page.getByRole('tooltip').innerText()).trim().length).toBeGreaterThan(0);
      await page.mouse.move(2, 2);
      await page.getByRole('tooltip').waitFor({ state: 'hidden' });
      // Inspect every editor sequentially: the current UI deliberately permits only one editor at a time.
      const descriptors = await sections.evaluateAll((nodes) =>
        nodes.map((node) => ({
          id: node.dataset.hotelSetting,
          title: node.querySelector('h2').textContent,
        })),
      );
      let fieldCount = 0;
      for (const descriptor of descriptors) {
        await openSection(descriptor.title);
        const panel = main.locator(`[data-hotel-setting="${descriptor.id}"]`);
        await panel.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
        expect(await main.getByRole('button', { name: 'Hủy', exact: true }).count()).toBe(1);
        expect(await panel.getByRole('button', { name: 'Lưu thay đổi', exact: true }).isDisabled()).toBe(true);
        if (descriptor.id === 'information') {
          expect(await panel.getByRole('combobox', { name: 'Mô hình', exact: true }).innerText()).toBe('Khách sạn');
          expect(await panel.getByRole('combobox', { name: 'Múi giờ', exact: true }).innerText()).toBe(
            '(GMT+07:00) Asia / Ho Chi Minh',
          );
        }
        if (descriptor.id === 'finance.cash_shift_mode')
          await panel.getByRole('combobox', { name: 'Chế độ ca thu ngân', exact: true }).waitFor();
        if (descriptor.id === 'einvoice.config')
          for (const choice of ['Cách phát hành', 'Nhà cung cấp', 'Môi trường nhà cung cấp'])
            await panel.getByRole('combobox', { name: choice, exact: true }).waitFor();
        const layout = await panel.evaluate((root) => {
          const box = (element) => element.getBoundingClientRect();
          const labels = [...root.querySelectorAll('label[for]')].filter((label) => label.textContent.trim());
          const rows = new Map();
          const problems = labels.flatMap((label) => {
            const control = root.ownerDocument.getElementById(label.htmlFor);
            const text = box(label);
            const lineHeight = parseFloat(globalThis.getComputedStyle(label).lineHeight) || 18;
            const found = [];
            if (label.scrollWidth > label.clientWidth + 1) found.push('clipped');
            if (Math.round(text.height / lineHeight) > 2) found.push('wraps');
            rows.set(Math.round(text.top), (rows.get(Math.round(text.top)) ?? 0) + 1);
            if (control && control.getAttribute('role') !== 'checkbox' && control.type !== 'checkbox') {
              // Unit adornments belong to the field's frame; its editable input can be narrower than that frame.
              const frame = label.nextElementSibling?.contains(control) ? label.nextElementSibling : control;
              const field = box(frame);
              const overlapX = Math.min(text.right, field.right) - Math.max(text.left, field.left);
              const overlapY = Math.min(text.bottom, field.bottom) - Math.max(text.top, field.top);
              if (overlapX > 1 && overlapY > 1) found.push('overlapped');
              if (field.width < 180) found.push(`narrow ${Math.round(field.width)}`);
              if (globalThis.getComputedStyle(control).fontSize !== '13px') found.push('inconsistent font');
              if (box(control).height > 36) found.push('oversized control');
            }
            return found.map((problem) => `${label.textContent.trim()}: ${problem}`);
          });
          const document = root.ownerDocument.documentElement;
          return {
            count: labels.length,
            problems,
            widestRow: Math.max(...rows.values()),
            columns: new Set(labels.map((label) => Math.round(box(label).left))).size,
            sideways: document.scrollWidth > document.clientWidth,
          };
        });
        fieldCount += layout.count;
        expect(layout.problems, descriptor.title).toEqual([]);
        expect(layout.widestRow, descriptor.title).toBeLessThanOrEqual(2);
        expect(layout.columns, descriptor.title).toBeLessThanOrEqual(2);
        expect(layout.sideways, descriptor.title).toBe(false);
        if (descriptor.id === 'einvoice.config')
          await page.screenshot({ path: resolve(directory, 'console-hotel-settings-edit-1280.png') });
        await panel.getByRole('button', { name: 'Hủy', exact: true }).click();
        expect(await panel.getByRole('textbox').count()).toBe(0);
      }
      expect(fieldCount).toBeGreaterThan(30);
      // A changed choice enables Save; an attempted section switch must preserve the draft.
      await openSection('Thông tin khách sạn');
      await information.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
      const model = information.getByRole('combobox', { name: 'Mô hình', exact: true });
      await model.click();
      await page.getByRole('option', { name: 'Khu nghỉ dưỡng', exact: true }).click();
      expect(await model.innerText()).toBe('Khu nghỉ dưỡng');
      expect(await information.getByRole('button', { name: 'Lưu thay đổi', exact: true }).isEnabled()).toBe(true);
      await openSection('Thuế VAT');
      expect(await information.isVisible()).toBe(true);
      expect(await model.innerText()).toBe('Khu nghỉ dưỡng');
      await expect.poll(() => page.getByText(/Vui lòng lưu thay đổi ở/).count()).toBeGreaterThan(0);
      expect(await information.getByText('Có thay đổi chưa lưu.', { exact: true }).count()).toBe(1);
      await information.getByRole('button', { name: 'Hủy', exact: true }).click();
      expect(await model.count()).toBe(0);
      expect(await information.locator('dd').allTextContents()).toContain('Khách sạn');
      await information.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
      expect(await model.innerText()).toBe('Khách sạn');
      expect(await information.getByRole('button', { name: 'Lưu thay đổi', exact: true }).isDisabled()).toBe(true);
      // A pristine editor closes automatically when selecting another section.
      await openSection('Thuế VAT');
      expect(await model.count()).toBe(0);
      expect(await information.getByRole('button', { name: 'Hủy', exact: true }).count()).toBe(0);
      // Explicit edit mode remains usable at both phone sizes, including all final actions.
      await openSection('Hóa đơn điện tử');
      const invoicePanel = main.locator('[data-hotel-setting="einvoice.config"]');
      await invoicePanel.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 720 });
        await invoicePanel.getByRole('textbox', { name: 'Tên người bán', exact: true }).fill('Công ty khách sạn');
        const overflow = await page.evaluate(() => {
          const width = globalThis.document.documentElement.clientWidth;
          const elements = [...globalThis.document.querySelectorAll('body *')]
            .filter((element) => element.getBoundingClientRect().right > width + 1)
            .map(
              (element) =>
                `${element.tagName}.${element.className}: ${Math.round(element.getBoundingClientRect().right)}`,
            )
            .slice(-15);
          return { overflowing: globalThis.document.documentElement.scrollWidth > width, elements };
        });
        expect(overflow, JSON.stringify(overflow.elements)).toMatchObject({ overflowing: false });
        await invoicePanel.getByRole('button', { name: 'Lưu thay đổi', exact: true }).scrollIntoViewIfNeeded();
        await page.screenshot({ path: resolve(directory, `console-hotel-settings-edit-${width}.png`) });
      }
      await invoicePanel.getByRole('button', { name: 'Hủy', exact: true }).click();
      // The main phone menu remains inert when closed, traps focus and restores its trigger on Escape.
      const sidebar = page.locator('aside');
      await expect.poll(() => sidebar.getAttribute('inert'), { timeout: 5000 }).not.toBeNull();
      const menu = page.getByRole('button', { name: 'Mở menu', exact: true });
      await menu.click();
      await expect.poll(() => sidebar.getAttribute('aria-modal'), { timeout: 5000 }).toBe('true');
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab');
        expect(await sidebar.evaluate((element) => element.contains(globalThis.document.activeElement))).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect
        .poll(() => menu.evaluate((element) => element === globalThis.document.activeElement), { timeout: 5000 })
        .toBe(true);
      await expect.poll(() => sidebar.getAttribute('inert'), { timeout: 5000 }).not.toBeNull();
      await page.screenshot({ path: resolve(directory, 'console-hotel-settings-read-320.png') });
      expect(
        await page.evaluate(
          () => globalThis.document.documentElement.scrollWidth > globalThis.document.documentElement.clientWidth,
        ),
      ).toBe(false);
      // Read-only rights expose saved values, never editable or merely disabled forms. Search remains available.
      identity.permissionCodes = ['property.accommodation.read', 'configuration.business_policy.read'];
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.reload();
      await information.getByRole('heading', { name: 'Thông tin khách sạn', exact: true }).waitFor();
      expect(await main.getByRole('button', { name: 'Chỉnh sửa', exact: true }).count()).toBe(0);
      expect(await sections.getByRole('textbox').count()).toBe(0);
      expect(await information.locator('dd').allTextContents()).toContain('Fixture Hotel');
      await openSection('Hóa đơn điện tử');
      expect(await main.getByRole('heading', { name: 'Thông tin người bán', exact: true }).isVisible()).toBe(true);
      expect(errors).toEqual([]);
      expect(unanswered).toEqual([]);
    } finally {
      releasePolicies?.();
      await cleanupAll(() => browser?.close(), stop);
    }
  },
  90000,
);
