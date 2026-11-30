import { installGuestSessionFixture } from './pwa-session-fixture.mjs';
import { chooseCalendarYear } from './calendar-year-wheel-controls.mjs';
import { chromium } from 'playwright';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startNext } from './pwa-host';
import { browserOptions } from './browser-fixture';
import { recordClientReports } from './client-reports.mjs';
import { verifyCheckinAnimation } from './checkin-animation-proof.mjs';
import {
  selectPwaLanguage,
  pwaLanguageTrigger,
  acceptPwaTerms,
  assertPwaFitsViewport,
  assertFieldStaysVisibleWithShrunkViewport,
} from './pwa-browser-controls.mjs';

const enabled = process.env.FE_CHECKIN_BROWSER_TEST === '1';
let origin = process.env.FE_CHECKIN_BROWSER_URL;
const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/checkin-browser');
const recordTour = process.env.FE_PWA_UX_RECORD === '1';
let host;
beforeAll(async () => {
  if (!enabled) return;
  await mkdir(directory, { recursive: true });
  if (!origin) {
    host = await startNext();
    origin = `${host.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}`;
    return;
  }
  await vi.waitFor(
    async () => {
      assert.equal((await fetch(`${origin}/`, { signal: globalThis.AbortSignal.timeout(1000) })).status, 200);
    },
    { timeout: 30_000, interval: 250 },
  );
}, 35_000);
afterAll(() => host?.stop());

it.runIf(process.env.FE_CHECKIN_BROWSER_TEST === '1')(
  'keeps declarations local until final submission and reopens a read-only receipt',
  async () => {
    const browser = await chromium.launch(browserOptions());
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'vi-VN',
      ...(recordTour ? { recordVideo: { dir: directory, size: { width: 390, height: 844 } } } : {}),
    });
    const page = await context.newPage();
    const capture = async (name) => {
      await assertPwaFitsViewport(page);
      if (!recordTour) return;
      await page.screenshot({ animations: 'disabled', path: resolve(directory, name + '.png') });
      if (!['02-purpose', '10-members-two'].includes(name)) return;
      await page.setViewportSize({ width: 320, height: 568 });
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      assert.equal(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        true,
      );
      await page.screenshot({ animations: 'disabled', path: resolve(directory, name + '-dark-320.png') });
      await selectPwaLanguage(page, 'en');
      await page.getByRole('tab', { name: /Members/ }).waitFor();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, name + '-en-320.png') });
      await selectPwaLanguage(page, 'ko');
      await page.getByRole('tab', { name: /일행/ }).waitFor();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, name + '-ko-320.png') });
      await selectPwaLanguage(page, 'vi');
      await page.getByRole('tab', { name: /Thành viên/ }).waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    };
    const animationProofs = [];
    const longHotelName = 'Khách sạn Đà Nẵng Riverside Boutique và khu nghỉ dưỡng dành cho gia đình';
    const verifyScene = async (scene, step, action = 'Tiếp tục', fit) =>
      animationProofs.push(
        await verifyCheckinAnimation(page, { scene, step, action, directory, capture: recordTour, fit }),
      );
    const requests = [],
      errors = [];
    let submitted;
    let latestReceipt;
    let submissionKey;
    let acceptedPosts = 0;
    let skipPosts = 0;
    let availabilityReads = 0;
    let optionsResponse = Promise.resolve();
    let expectedNetworkError = false;
    const date = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const label = (value) =>
      new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (entry) => {
      if (entry.type() === 'error') {
        if (!expectedNetworkError && entry.text().includes('net::ERR_FAILED')) expectedNetworkError = true;
        else errors.push(entry.text());
      }
    });
    const reports = await recordClientReports(page);
    await page.route('**/api/guest/public/**', async (route) => {
      const request = route.request();
      requests.push({ method: request.method(), url: new URL(request.url()).pathname });
      if (new URL(request.url()).pathname.endsWith('/options')) {
        await optionsResponse;
        const dates = new URL(request.url()).searchParams;
        if (dates.has('checkInDate')) {
          availabilityReads++;
          assert.equal(dates.get('checkInDate'), date);
          assert.equal(dates.get('checkOutDate'), tomorrow);
        }
        return route.fulfill({
          json: {
            accommodationName: request.url().includes('/long-hotel/')
              ? longHotelName
              : request.url().includes('/other-hotel/')
                ? 'Hotel Replacement'
                : 'Sông Hàn Boutique',
            today: date,
            maxCheckInDate: tomorrow,
            asksGroupPayment: true,
            roomTypes: [
              { id: 'hotel-family', name: 'Phòng Gia Đình Sông Hàn', maxAdult: 4, maxChildren: 2, availableCount: 3 },
              { id: 'hotel-sold', name: 'Phòng Hướng Phố', maxAdult: 2, maxChildren: 0, availableCount: 0 },
            ],
          },
        });
      }
      if (request.method() === 'POST') {
        submitted = request.postDataJSON();
        const key = request.headers()['idempotency-key'];
        assert.match(key ?? '', /^[a-f0-9]{64}$/);
        if (new URL(request.url()).pathname.includes('/skip-hotel/')) {
          skipPosts++;
          await route.fulfill({
            status: 201,
            json: { groupId: 'skip-group', code: 'SKIP12', groupToken: 'skip-group-token' },
          });
          return;
        }
        if (!submissionKey) {
          submissionKey = key;
          ++acceptedPosts;
          await route.abort('failed');
          return;
        }
        assert.equal(key, submissionKey, 'retry keeps the same submission key');
        await new Promise((resolve) => setTimeout(resolve, 200));
        await route.fulfill({
          status: 201,
          json: { groupId: 'group-1', code: 'AB12CD', groupToken: 'test-group-token' },
        });
        return;
      }
      const people = [submitted.representative, ...submitted.members].map((person, index) => ({
        id: 'identity-' + index,
        checkinGroupId: request.url().includes('/skip-hotel/') ? 'skip-group' : 'group-1',
        role: index === 0 ? 'REPRESENTATIVE' : 'MEMBER',
        ageGroup: 'ADULT',
        gender: person.gender,
        birthYear: 1990,
        nationality: person.nationality,
        purged: false,
        anonymised: false,
        purgeAfter: null,
        person: { ...person, stayPurpose: submitted.purpose, stayPurposeDetail: submitted.purposeDetail },
      }));
      latestReceipt = {
        id: request.url().includes('/skip-hotel/') ? 'skip-group' : 'group-1',
        code: request.url().includes('/skip-hotel/') ? 'SKIP12' : 'AB12CD',
        checkInDate: submitted.checkInDate,
        checkOutDate: submitted.checkOutDate,
        purpose: submitted.purpose,
        roomPreference: null,
        preferredRoomTypeId: submitted.preferredRoomTypeId,
        preferredRoomTypeName: submitted.preferredRoomTypeId ? 'Phòng Gia Đình Sông Hàn' : null,
        otaSource: submitted.otaSource ?? null,
        status: 'SUBMITTED',
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        people,
      };
      // The skip-hotel declaration reads slowly, so the scenario can see what shows while a new one loads.
      if (request.url().includes('/skip-hotel/')) await new Promise((resolve) => setTimeout(resolve, 400));
      await route.fulfill({ json: latestReceipt });
    });
    try {
      await installGuestSessionFixture(page);
      await page.goto(`${origin}/checkin?accommodation=hotel`);
      // The header names the hotel the link declares to, not the product.
      await page.getByText('Sông Hàn Boutique', { exact: true }).waitFor();
      assert.equal(await page.getByText('StayFlow', { exact: true }).count(), 0);
      assert.equal(await page.getByText('Chọn ngày ghé thăm').count(), 0);
      await capture('01-welcome');
      await page.goto(`${origin}/checkin?accommodation=long-hotel`);
      await page.getByText(longHotelName, { exact: true }).waitFor();
      await page.setViewportSize({ width: 320, height: 568 });
      const hotelHeading = page.getByText(longHotelName, { exact: true });
      assert.equal(
        await hotelHeading.evaluate((node) => node.closest('[title]')?.getAttribute('title')),
        longHotelName,
        'the full hotel name remains available when clamped',
      );
      const nameBox = await hotelHeading.boundingBox();
      const logoBox = await page.getByRole('img', { name: 'DIID', exact: true }).boundingBox();
      const languageBox = await pwaLanguageTrigger(page).boundingBox();
      assert.ok(
        nameBox &&
          logoBox &&
          languageBox &&
          Math.abs(nameBox.y + nameBox.height / 2 - (logoBox.y + logoBox.height / 2)) < 3,
        'hotel name and logo share one balanced header row',
      );
      assert.ok(nameBox.x + nameBox.width <= languageBox.x + 1, 'long names leave language controls tappable');
      assert.equal(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        true,
      );
      await capture('header-long-hotel-320');
      await pwaLanguageTrigger(page).click();
      assert.equal(await page.getByRole('menuitemradio').count(), 3);
      assert.equal(
        await page.getByRole('menuitemradio', { name: 'Tiếng Việt', exact: true }).getAttribute('aria-checked'),
        'true',
      );
      await capture('header-language-menu-320');
      await page.keyboard.press('Escape');
      assert.equal(
        await pwaLanguageTrigger(page).evaluate((node) => node === globalThis.document.activeElement),
        true,
        'language popup returns keyboard focus to its icon',
      );
      await page.emulateMedia({ colorScheme: 'dark' });
      await capture('header-long-hotel-dark-320');
      await pwaLanguageTrigger(page).click();
      await capture('header-language-menu-dark-320');
      const menuContrast = await page
        .getByRole('menuitemradio', { name: 'Tiếng Việt', exact: true })
        .evaluate((node) => {
          const text = node.querySelector('[lang="vi"]') ?? node;
          const foreground = globalThis.getComputedStyle(text).color;
          let backgroundNode = node;
          let background;
          while (backgroundNode) {
            background = globalThis.getComputedStyle(backgroundNode).backgroundColor;
            if (background !== 'rgba(0, 0, 0, 0)' && background !== 'transparent') break;
            backgroundNode = backgroundNode.parentElement;
          }
          const luminance = (rgb) => {
            const components = rgb
              .match(/[\d.]+/g)
              .slice(0, 3)
              .map(Number);
            return components
              .map((value) => {
                const normalized = value / 255;
                return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
              })
              .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
          };
          const levels = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
          return { foreground, background, ratio: (levels[0] + 0.05) / (levels[1] + 0.05) };
        });
      await writeFile(resolve(directory, 'header-menu-contrast.json'), JSON.stringify(menuContrast, null, 2));
      assert.ok(menuContrast.ratio >= 4.5, 'the selected language label meets normal-text contrast in dark mode');
      await page.keyboard.press('Escape');
      await page.emulateMedia({ colorScheme: 'light' });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${origin}/checkin?accommodation=hotel`);
      await page.getByText('Sông Hàn Boutique', { exact: true }).waitFor();
      const tabs = page.getByRole('tab');
      assert.equal(await tabs.count(), 2, 'exactly two persistent destinations');
      const checkinTab = page.getByRole('tab', { name: 'Check-in', exact: true });
      const membersTab = page.getByRole('tab', { name: /Thành viên/ });
      await checkinTab.focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await membersTab.getAttribute('aria-selected'), 'true');
      assert.equal(await membersTab.evaluate((node) => node === globalThis.document.activeElement), true);
      assert.equal(await checkinTab.getAttribute('tabindex'), '-1');
      assert.equal(await membersTab.getAttribute('tabindex'), '0');
      await capture('12-members-empty');
      await page.keyboard.press('Tab');
      assert.equal(
        await page
          .locator('#declaration-panel-members')
          .evaluate((panel) => panel.contains(globalThis.document.activeElement)),
        true,
        'Tab from the active destination enters its panel',
      );
      await membersTab.focus();
      await page.keyboard.press('Home');
      assert.equal(await checkinTab.getAttribute('aria-selected'), 'true');
      await page.keyboard.press('End');
      assert.equal(await membersTab.getAttribute('aria-selected'), 'true');
      await page.keyboard.press('ArrowRight');
      assert.equal(await checkinTab.getAttribute('aria-selected'), 'true', 'keyboard wraps destinations');
      const termsCheckbox = page.getByRole('checkbox', { name: 'Tôi đồng ý với Điều khoản sử dụng', exact: true });
      await termsCheckbox.waitFor();
      assert.equal(await termsCheckbox.getAttribute('aria-checked'), 'false');
      assert.equal(await page.getByRole('button', { name: 'Bắt đầu', exact: true }).isEnabled(), true);
      const termsLink = page.getByRole('link', { name: 'Điều khoản sử dụng', exact: true });
      const canonicalTerms = 'https://room.diid.vn/landing-page/dieu-khoan-su-dung';
      assert.equal(await termsLink.getAttribute('href'), canonicalTerms);
      assert.equal(await termsLink.getAttribute('target'), '_blank');
      await page.context().route(canonicalTerms, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<title>Terms navigation fixture</title><p>Navigation fixture only</p>',
        }),
      );
      const originalUrl = page.url();
      const popupPromise = page.waitForEvent('popup');
      await termsLink.click();
      const termsPopup = await popupPromise;
      await termsPopup.waitForLoadState();
      assert.equal(termsPopup.url(), canonicalTerms);
      await termsPopup.close();
      assert.equal(page.url(), originalUrl, 'terms open separately and preserve the PWA');
      assert.equal(await termsCheckbox.getAttribute('aria-checked'), 'false', 'reading does not imply agreement');
      assert.equal(await page.getByRole('button', { name: 'Bắt đầu', exact: true }).isEnabled(), true);
      await termsCheckbox.focus();
      await page.keyboard.press('Space');
      assert.equal(await termsCheckbox.getAttribute('aria-checked'), 'true');
      await page.keyboard.press('Space');
      assert.equal(await page.getByRole('button', { name: 'Bắt đầu', exact: true }).isEnabled(), true);
      await capture('terms-welcome-unchecked');
      await page.setViewportSize({ width: 320, height: 568 });
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await capture('terms-welcome-dark-320');
      assert.equal(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        true,
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      await acceptPwaTerms(page);
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      assert.equal(
        await page.evaluate(() => globalThis.localStorage.getItem('stayflow-guest:terms-acknowledgment') !== null),
        true,
        'starting stores the acknowledgment before the reload regression',
      );
      // The agreement renders before options arrive after reload; hold that response to cover the loading state.
      let releaseOptions;
      optionsResponse = new Promise((resolve) => {
        releaseOptions = resolve;
      });
      try {
        await page.reload();
        await termsCheckbox.waitFor();
        assert.equal(
          await termsCheckbox.getAttribute('aria-checked'),
          'false',
          'a previously stored acknowledgment never prechecks a newly displayed agreement',
        );
        assert.equal(await page.getByRole('button', { name: 'Bắt đầu', exact: true }).isEnabled(), false);
      } finally {
        releaseOptions();
      }
      await expect.poll(() => page.getByRole('button', { name: 'Bắt đầu', exact: true }).isEnabled()).toBe(true);
      await capture('terms-returning-guest-unchecked');
      // D1: starting without agreeing is pressable; it explains the agreement and stays on the terms.
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await page.getByText('Hãy đồng ý với Điều khoản sử dụng để tiếp tục.', { exact: true }).waitFor();
      await acceptPwaTerms(page);
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await verifyScene('dates', 1);
      // D1: dates are required; pressing on explains the missing range and sends nothing.
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Vui lòng chọn ngày nhận và trả phòng.', { exact: true }).waitFor();
      assert.equal(requests.filter((r) => r.method === 'POST').length, 0, 'invalid drafts send no mutations');
      // The guided calendar is already visible and explicitly advances from arrival to departure.
      await page.getByRole('group', { name: 'Thời gian lưu trú', exact: true }).waitFor();
      await page.getByRole('button', { name: label(date), exact: true }).click();
      if (date.slice(0, 7) !== tomorrow.slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).click();
      await page.getByRole('button', { name: label(tomorrow), exact: true }).click();
      await page.getByRole('button', { name: /^Trả phòng:/ }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Tiếp tục', exact: true }).isEnabled(), true);
      await page.getByRole('button', { name: /^Trả phòng:/ }).click();
      assert.equal(
        await page.getByRole('button', { name: label(tomorrow), exact: true }).getAttribute('aria-pressed'),
        'true',
      );
      await page.getByRole('button', { name: 'Chọn lại', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Vui lòng chọn ngày nhận và trả phòng.', { exact: true }).waitFor();
      await page.getByRole('button', { name: label(date), exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Vui lòng chọn ngày trả phòng.', { exact: true }).waitFor();
      if (date.slice(0, 7) !== tomorrow.slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).click();
      await page.getByRole('button', { name: label(tomorrow), exact: true }).click();
      await page.screenshot({ path: resolve(directory, 'stay-dates-selected.png'), fullPage: true });
      // Returning from an unfinished edit must not leave a complete retained range blocked.
      await page.getByRole('button', { name: /^Nhận phòng:/ }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Vui lòng chọn ngày trả phòng.', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Tiếp tục', exact: true }).isEnabled(), true);
      await page.getByRole('button', { name: /^Nhận phòng:/ }).click();
      if (date.slice(0, 7) !== tomorrow.slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).click();
      await page.getByRole('button', { name: label(tomorrow), exact: true }).click();
      await page.getByRole('button', { name: /^Trả phòng/ }).click();
      assert.equal(
        await page.getByRole('button', { name: label(tomorrow), exact: true }).getAttribute('aria-disabled'),
        'true',
        'switching endpoint preserves the newly selected arrival rather than restoring the old one',
      );
      await page.getByRole('button', { name: 'Chọn lại', exact: true }).click();
      await page.getByRole('button', { name: label(date), exact: true }).click();
      if (date.slice(0, 7) !== tomorrow.slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).click();
      await page.getByRole('button', { name: label(tomorrow), exact: true }).click();

      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      // Required fields explain errors beside the control rather than in a detached toast.
      await page.locator('[role="progressbar"][aria-valuenow="2"]').waitFor();
      await verifyScene('purpose', 2);
      assert.equal(await page.locator('.checkin-panel').getByRole('combobox').count(), 1, 'purpose has one dropdown');
      await capture('02-purpose');
      const toasts = page.locator('[data-toast-layer] [data-state="open"]');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Vui lòng chọn một mục.', { exact: true }).waitFor();
      assert.equal(await toasts.count(), 0);
      assert.equal(
        await page.getByRole('combobox', { name: 'Mục đích lưu trú', exact: true }).getAttribute('aria-invalid'),
        'true',
      );
      await capture('validation-purpose-inline');
      // R6-web-21: the shared listbox select, not a native select. Its prompt is a placeholder, never an option.
      const purpose = page.getByRole('combobox', { name: 'Mục đích lưu trú', exact: true });
      assert.equal((await purpose.innerText()).trim(), 'Chọn mục đích lưu trú');
      await purpose.click();
      assert.equal(await page.getByRole('listbox').count(), 1, 'purpose has one open option surface');
      assert.equal(await page.getByRole('searchbox').count(), 0, 'short purpose options need no search field');
      assert.equal(await page.getByRole('option', { name: 'Chọn mục đích lưu trú', exact: true }).count(), 0);
      assert.equal(await page.locator('[role="option"][aria-selected="true"]').count(), 0);
      await page.getByRole('option', { name: 'Mục đích khác', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Vui lòng nhập lý do lưu trú chi tiết.', { exact: true }).waitFor();
      assert.equal(await toasts.count(), 0);
      await capture('validation-purpose-detail-inline');
      assert.equal(requests.filter((r) => r.method === 'POST').length, 0);
      await page
        .getByRole('textbox', { name: 'Lý do lưu trú chi tiết', exact: true })
        .fill('Tham gia sự kiện cộng đồng');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('[role="progressbar"][aria-valuenow="3"]').waitFor();
      await verifyScene('room', 3);
      const roomChoice = page.getByRole('combobox', { name: 'Chọn hạng phòng', exact: true });
      assert.equal(
        await page.locator('.checkin-panel').getByRole('combobox').count(),
        1,
        'room types have one dropdown',
      );
      await page.setViewportSize({ width: 320, height: 568 });
      await roomChoice.click();
      const roomList = page.getByRole('listbox', { name: 'Chọn hạng phòng', exact: true });
      const soldOut = page.getByRole('option', { name: /Phòng Hướng Phố/ });
      const availableRoom = page.getByRole('option', { name: /Phòng Gia Đình Sông Hàn/ });
      await availableRoom.getByText('Còn 3 phòng · Tối đa 4 người lớn · 2 trẻ em', { exact: true }).waitFor();
      assert.equal(await soldOut.getAttribute('aria-disabled'), 'true');
      await soldOut.click({ force: true });
      assert.equal(await roomList.isVisible(), true, 'forced pointer activation cannot choose a sold-out type');
      assert.equal((await roomChoice.innerText()).trim(), 'Nhờ lễ tân tư vấn');
      await roomList.focus();
      await page.keyboard.press('End');
      assert.equal(await soldOut.getAttribute('data-active'), 'true', 'sold-out types remain keyboard discoverable');
      await page.keyboard.press('Enter');
      assert.equal(await roomList.isVisible(), true, 'keyboard activation cannot choose a sold-out type');
      assert.equal((await roomChoice.innerText()).trim(), 'Nhờ lễ tân tư vấn');
      assert.equal(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        true,
      );
      const optionBounds = await availableRoom.boundingBox();
      assert.ok(
        optionBounds && optionBounds.x >= 0 && optionBounds.x + optionBounds.width <= 320,
        'availability/capacity wrap inside the narrow dropdown',
      );
      await capture('03-room-availability');
      assert.ok(availabilityReads > 0, 'availability requests use selected stay dates');
      await availableRoom.click();
      assert.equal((await roomChoice.innerText()).trim(), 'Phòng Gia Đình Sông Hàn');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('[role="progressbar"][aria-valuenow="4"]').waitFor();
      await verifyScene('channel', 4);
      assert.equal(
        await page.locator('.checkin-panel').getByRole('combobox').count(),
        1,
        'booking channels have one dropdown',
      );
      await capture('04-booking-channel');
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      assert.equal(
        (await page.getByRole('combobox', { name: 'Chọn hạng phòng', exact: true }).innerText()).trim(),
        'Phòng Gia Đình Sông Hàn',
      );
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      assert.equal(
        await page.getByRole('textbox', { name: 'Lý do lưu trú chi tiết', exact: true }).inputValue(),
        'Tham gia sự kiện cộng đồng',
      );
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('combobox', { name: 'Bạn đặt phòng qua đâu?', exact: true }).click();
      assert.equal(await page.getByRole('listbox').count(), 1, 'channel has one open option surface');
      assert.equal(await page.getByRole('searchbox').count(), 0, 'short booking channel options need no search field');
      await page.getByRole('listbox').evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      assert.equal(await page.getByRole('listbox').count(), 1, 'scrolling options does not duplicate the dropdown');
      await page.getByRole('option', { name: 'Đặt trực tiếp với khách sạn', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await verifyScene('introduction', 5, 'Quét CCCD / căn cước');
      const next = () => page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      const question = (value) => page.locator(`[data-person-question="${value}"]`);
      async function chooseBirth() {
        const shoot = (step) =>
          page.screenshot({ animations: 'disabled', path: resolve(directory, `person-birth-${step}.png`) });
        await page.locator('[id$="-dateOfBirth"]').click();
        await page.getByRole('button', { name: /^Chọn năm và tháng: / }).waitFor();
        await shoot('days');
        await chooseCalendarYear(page, 1990, { onStep: shoot });
        await page.getByRole('button', { name: label('1990-' + date.slice(5, 7) + '-02'), exact: true }).click();
      }
      async function advanceToAddress() {
        for (let index = 0; index < 6 && !(await question('address').count()); index++) await next();
        await question('address').waitFor();
      }
      async function returnToName() {
        for (let index = 0; index < 6 && !(await question('name').count()); index++)
          await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
        await question('name').waitFor();
      }
      async function fill(prefix, name, documentNumber, country, { save = true } = {}) {
        if (prefix === 'representative')
          await page.getByRole('button', { name: 'Nhập tay / dùng hộ chiếu', exact: true }).click();
        await question('name').waitFor();
        await page.locator('#' + prefix + '-fullName').fill(name);
        await page.locator(`[role="progressbar"][aria-valuenow="${prefix === 'representative' ? 5 : 6}"]`).waitFor();
        await next();
        await question('birth').waitFor();
        await chooseBirth();
        await next();
        await question('profile').waitFor();
        if (country) {
          // Nationality is selected by searchable translated name; the payload contains its ISO code.
          await page.locator('#' + prefix + '-nationality').click();
          await page.getByRole('searchbox', { name: 'Gõ để tìm', exact: true }).fill('han');
          assert.equal(await page.getByRole('option', { name: 'Việt Nam', exact: true }).count(), 0);
          await page.getByRole('option', { name: country, exact: true }).click();
        }
        await next();
        await question('document').waitFor();
        assert.equal(
          await page.locator('#' + prefix + '-documentNumber').getAttribute('inputmode'),
          country ? 'text' : 'numeric',
        );
        await page.locator('#' + prefix + '-documentNumber').fill(documentNumber);
        await next();
        if (await question('reason').count()) {
          await page.locator('#' + prefix + '-stayPurposeDetail').fill('Tham gia sự kiện cộng đồng');
          await next();
        }
        await question('address').waitFor();
        await page.locator('#' + prefix + '-address').fill('12 Tran Phu, Da Nang');
        if (save) await page.getByRole('button', { name: /^Lưu thông tin(?: người này)?$/ }).click();
      }
      // Permission is requested only by the guide CTA, and a denied camera keeps a recoverable modal.
      await page.evaluate(() => {
        globalThis.__cameraRequests = 0;
        Object.defineProperty(globalThis.navigator.mediaDevices, 'getUserMedia', {
          configurable: true,
          value: () => {
            globalThis.__cameraRequests += 1;
            return Promise.reject(new globalThis.DOMException('Denied test permission', 'NotAllowedError'));
          },
        });
      });
      await page.getByRole('button', { name: 'Quét CCCD / căn cước', exact: true }).click();
      assert.equal(await page.evaluate(() => globalThis.__cameraRequests), 0);
      await page.getByText('Đưa mặt có mã QR vào khung', { exact: true }).waitFor();
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
        const guide = page.locator('.checkin-panel');
        const guideArt = guide.locator('svg[data-checkin-scene="scan"]');
        const privacy = guide.getByText('Ảnh xử lý trên máy, không tải lên.', { exact: true });
        const privacyBox = await privacy.boundingBox();
        const artBox = await guideArt.boundingBox();
        assert.ok(
          privacyBox &&
            artBox &&
            privacyBox.y >= artBox.y + artBox.height &&
            privacyBox.y - (artBox.y + artBox.height) <= 40,
          'the concise privacy note sits directly under the scan illustration',
        );
        assert.equal(
          await privacy.evaluate(
            (node) =>
              node.getBoundingClientRect().height <= parseFloat(globalThis.getComputedStyle(node).lineHeight) * 1.5,
          ),
          true,
          'privacy note stays on one line',
        );
        assert.equal(
          await guide.getByRole('button', { name: 'Nhập thông tin bằng tay', exact: true }).count(),
          0,
          'manual entry is not duplicated outside the camera modal',
        );
        const openCamera = guide.getByRole('button', { name: 'Tôi hiểu rồi', exact: true });
        assert.equal(
          await openCamera.evaluate((node) => {
            const box = node.getBoundingClientRect();
            return node.contains(globalThis.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
          }),
          true,
          'guide camera action is initially tappable',
        );
        await capture(`guide-simplified-dark-${viewport.width}`);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      await capture('05-guide');
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'pwa-scan-guide.png') });
      await page.getByRole('button', { name: 'Tôi hiểu rồi', exact: true }).click();
      const scanModal = page.getByRole('dialog', { name: 'Camera quét CCCD', exact: true });
      await scanModal.getByRole('button', { name: 'Thử lại camera', exact: true }).waitFor();
      await capture('06-camera-denied');
      assert.equal(await page.evaluate(() => globalThis.__cameraRequests), 1);
      await scanModal.getByRole('button', { name: 'Đóng', exact: true }).click();
      await scanModal.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await fill('representative', 'Nguyễn An', '001190123456');
      // Companions get their own step before the final one; a guest travelling alone passes straight through.
      const companionsTitle = page.getByRole('heading', { name: 'Bạn đi cùng ai không?', exact: true });
      await verifyScene('party', 6, 'Thêm người đi cùng');
      await companionsTitle.waitFor();
      await capture('07-companions');
      await page.getByRole('button', { name: 'Thêm người đi cùng', exact: true }).click();
      const companionEntry = page.getByRole('heading', { name: 'Thêm một người bạn đồng hành', exact: true });
      await companionEntry.waitFor();
      await page.getByRole('button', { name: 'Nhập tay / dùng hộ chiếu', exact: true }).click();
      await question('name').waitFor();
      await page.locator('[role="progressbar"][aria-valuenow="6"]').waitFor();
      await page.locator('#member-0-fullName').fill('Bạn đồng hành nháp');
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await companionEntry.waitFor();
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await companionsTitle.waitFor();
      assert.equal(await page.getByRole('button', { name: 'Thêm người đi cùng', exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Tiếp tục nhập', exact: true }).click();
      assert.equal(
        await page.locator('#member-0-fullName').inputValue(),
        'Bạn đồng hành nháp',
        'the companions step resumes an unsaved companion',
      );
      await page.getByRole('button', { name: 'Hủy chỉnh sửa', exact: true }).click();
      await companionsTitle.waitFor();
      await page.getByRole('button', { name: 'Thêm người đi cùng', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Tôi đi một mình', exact: true }).click();
      await page.locator('[role="progressbar"][aria-valuenow="7"]').waitFor();
      await page.getByRole('heading', { name: 'Sẵn sàng nhận mã QR', exact: true }).waitFor();
      await capture('07-ready-qr');
      async function expandMembers() {
        await page.getByRole('tab', { name: /Thành viên/ }).click();
        const group = page.getByRole('button', { name: /^Đoàn của bạn/ });
        if ((await group.count()) && (await group.getAttribute('aria-expanded')) === 'false') await group.click();
      }
      async function findPerson(name) {
        const trigger = page.getByRole('button', { name, exact: true });
        for (let index = 0; index < 10 && !(await trigger.count()); index++) {
          const following = page.getByRole('button', { name: 'Trang tiếp', exact: true });
          if (!(await following.count()) || !(await following.isEnabled())) break;
          await following.click();
        }
        if (!(await trigger.count())) {
          const previous = page.getByRole('button', { name: 'Trang trước', exact: true });
          for (let index = 0; index < 10 && (await previous.count()) && (await previous.isEnabled()); index++) {
            await previous.click();
            if (await trigger.count()) break;
          }
        }
        await trigger.waitFor();
      }
      async function openPerson(name) {
        await findPerson(name);
        await page.getByRole('button', { name, exact: true }).click();
        await page.getByRole('dialog').waitFor();
        await capture('member-details');
        const memberViewport = page.viewportSize();
        await page.setViewportSize({ width: 320, height: 568 });
        await assertPwaFitsViewport(page);
        const citizenNumber = page.getByRole('dialog').getByText(/^\d{12}$/, { exact: true });
        if ((await citizenNumber.count()) === 1) {
          const numberFits = await citizenNumber.evaluate(
            (node) =>
              node.getBoundingClientRect().height <=
              parseFloat(node.ownerDocument.defaultView.getComputedStyle(node).lineHeight) + 1,
          );
          assert.equal(numberFits, true);
        }
        await capture('member-details-320');
        await page.setViewportSize(memberViewport);
        await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
      }
      async function editPerson(name) {
        await findPerson(name);
        await page.getByRole('button', { name, exact: true }).click();
        await page
          .getByRole('dialog', { name: 'Thông tin thành viên', exact: true })
          .getByRole('button', { name: /^(Sửa|Tiếp tục nhập)$/ })
          .click();
      }
      async function addPerson() {
        const add = page.getByRole('button', { name: 'Thêm người đi cùng', exact: true });
        if (await add.count()) {
          await add.click();
          await page
            .getByRole('dialog', { name: 'Thêm người đi cùng', exact: true })
            .getByRole('button', { name: 'Nhập tay / dùng hộ chiếu', exact: true })
            .click();
        } else await page.getByRole('button', { name: 'Tiếp tục nhập', exact: true }).last().click();
      }
      // Editing a saved representative is a Members action, not a restart of onboarding.
      await expandMembers();
      await editPerson('Nguyễn An');
      await page.locator('#representative-fullName').fill('Nguyễn An đang sửa');
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      assert.equal(
        await membersTab.getAttribute('aria-selected'),
        'true',
        'Back from the first saved-person field returns to Members',
      );
      assert.equal(await page.getByRole('heading', { name: 'Làm quen với bạn nhé', exact: true }).isVisible(), false);
      await capture('member-edit-back-retains-draft');
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'member-edit-back-retains-draft.png') });
      await editPerson('Nguyễn An đang sửa');
      assert.equal(
        await page.locator('#representative-fullName').inputValue(),
        'Nguyễn An đang sửa',
        'Back retains the unfinished representative edit',
      );
      await page.getByRole('button', { name: 'Hủy chỉnh sửa', exact: true }).click();
      await checkinTab.click();
      // Changing trip metadata never locks edits to an already saved person; submission still requires dates.
      for (let step = 0; step < 5; step++) await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await page.getByRole('button', { name: 'Chọn lại', exact: true }).click();
      await expandMembers();
      await openPerson('Nguyễn An');
      await editPerson('Nguyễn An');
      await advanceToAddress();
      await page.getByRole('button', { name: /^Lưu thông tin(?: người này)?$/ }).click();
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      await page.getByRole('heading', { name: 'Thời gian lưu trú', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Hoàn tất và tạo QR', exact: true }).count(), 0);
      // D1: missing trip dates keep the guest on the dates step with the problem shown.
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Vui lòng chọn ngày nhận và trả phòng.', { exact: true }).waitFor();
      assert.equal(
        requests.filter((request) => request.method === 'POST').length,
        0,
        'missing trip dates cannot silently submit',
      );
      await expandMembers();
      await openPerson('Nguyễn An');
      await editPerson('Nguyễn An');
      await page.getByRole('button', { name: 'Hủy chỉnh sửa', exact: true }).click();
      assert.equal(await membersTab.getAttribute('aria-selected'), 'true', 'Cancel returns to Members');
      await checkinTab.click();
      await page.getByRole('heading', { name: 'Thời gian lưu trú', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Hoàn tất và tạo QR', exact: true }).count(), 0);
      await page.getByRole('button', { name: label(date), exact: true }).click();
      if (date.slice(0, 7) !== tomorrow.slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).click();
      await page.getByRole('button', { name: label(tomorrow), exact: true }).click();
      for (let step = 0; step < 4; step++) await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await expandMembers();
      await addPerson();
      await fill('member-0', 'Pending new companion', '001190999999', undefined, { save: false });
      await page.locator('#member-0-address').fill('Pending address');
      await returnToName();
      await capture('08-member-editor');
      await expandMembers();
      await page.getByText('Chưa lưu', { exact: true }).first().waitFor();
      await capture('09-members-pending');
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      assert.equal(await page.locator('#member-0-fullName').inputValue(), 'Pending new companion');
      await advanceToAddress();
      assert.equal(
        await page.locator('#member-0-address').inputValue(),
        'Pending address',
        'tab round-trip retains unsaved input',
      );
      await returnToName();
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      await page.getByRole('button', { name: 'Hoàn tất và tạo QR', exact: true }).click();
      assert.equal(
        requests.filter((request) => request.method === 'POST').length,
        0,
        'unfinished new person blocks QR submission',
      );
      assert.equal(await page.locator('#member-0-fullName').inputValue(), 'Pending new companion');
      await page
        .getByText('Bạn còn thông tin chưa lưu. Lưu hoặc hủy chỉnh sửa người này trước khi tạo QR.', { exact: true })
        .waitFor();
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await expandMembers();
      await addPerson();
      assert.equal(
        await page.locator('#member-0-fullName').inputValue(),
        'Pending new companion',
        'Back retains a new companion draft',
      );
      await advanceToAddress();
      assert.equal(await page.locator('#member-0-address').inputValue(), 'Pending address');
      await returnToName();
      await page.getByRole('button', { name: 'Hủy chỉnh sửa', exact: true }).click();
      await expandMembers();
      await addPerson();
      assert.equal(
        await page.locator('#member-0-fullName').inputValue(),
        '',
        'explicit Cancel discards the pending new draft',
      );
      await fill('member-0', 'Kim Min-ji', 'M12345678', 'Hàn Quốc');
      await expandMembers();
      await openPerson('Kim Min-ji');
      await capture('10-members-two');
      await editPerson('Kim Min-ji');
      await page.locator('#member-0-fullName').fill('Changed unsaved name');
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      assert.equal(
        requests.filter((request) => request.method === 'POST').length,
        0,
        'unfinished stored-person edits block sending old fields',
      );
      assert.equal(await page.locator('#member-0-fullName').inputValue(), 'Changed unsaved name');
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await expandMembers();
      await openPerson('Nguyễn An');
      await editPerson('Nguyễn An');
      assert.equal(
        await page.locator('#representative-fullName').inputValue(),
        'Nguyễn An',
        'another person never inherits the member draft',
      );
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      assert.equal(
        await membersTab.getAttribute('aria-selected'),
        'true',
        'Back from a saved representative edit returns directly to Members',
      );
      await expandMembers();
      await openPerson('Changed unsaved name');
      await editPerson('Changed unsaved name');
      assert.equal(
        await page.locator('#member-0-fullName').inputValue(),
        'Changed unsaved name',
        'Back retains edits under the stable member identity',
      );
      await page.getByRole('button', { name: 'Hủy chỉnh sửa', exact: true }).click();
      assert.equal(await page.getByText('Changed unsaved name', { exact: true }).count(), 0);
      await expandMembers();
      await openPerson('Kim Min-ji');
      await editPerson('Kim Min-ji');
      assert.equal(
        await page.locator('#member-0-fullName').inputValue(),
        'Kim Min-ji',
        'Cancel restores the saved member',
      );
      await page.getByRole('button', { name: 'Hủy chỉnh sửa', exact: true }).click();
      await expandMembers();
      await addPerson();
      await fill('member-1', 'Nguyễn An', '001190123456');
      await page
        .getByText('Giấy tờ này đã có trong đoàn: Nguyễn An. Vui lòng sửa người đã có.', { exact: true })
        .waitFor();
      await page.getByRole('button', { name: 'Hủy chỉnh sửa', exact: true }).click();
      await expandMembers();
      await addPerson();
      await fill('member-1', 'Trần Tạm', '001190123457');
      await expandMembers();
      await openPerson('Trần Tạm');
      await editPerson('Trần Tạm');
      await page.locator('#member-1-fullName').fill('Pending removed person');
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await expandMembers();
      await openPerson('Pending removed person');
      await page.getByRole('button', { name: 'Pending removed person', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Thông tin thành viên', exact: true })
        .getByRole('button', { name: 'Tùy chọn Pending removed person', exact: true })
        .click();
      await page.getByRole('menuitem', { name: 'Xóa', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Xóa thành viên khỏi đoàn?', exact: true })
        .getByRole('button', { name: 'Xóa thành viên', exact: true })
        .click();
      assert.equal(await page.getByText('Trần Tạm', { exact: true }).count(), 0);
      await addPerson();
      assert.equal(
        await page.locator('#member-1-fullName').inputValue(),
        '',
        'Removing a stored person cannot leak their pending draft to a new person',
      );
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click(); // a pristine new draft does not block final submission
      assert.equal(requests.filter((r) => r.method === 'POST').length, 0, 'all complete drafts stay local');
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'pwa-party.png') });
      assert.equal(
        await page.evaluate(() =>
          JSON.stringify({ ...globalThis.localStorage, ...globalThis.sessionStorage }).includes('Nguyễn'),
        ),
        false,
      );
      assert.equal(
        await page.getByRole('button', { name: 'Quay lại', exact: true }).evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return element.contains(
            globalThis.document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
          );
        }),
        true,
        'wizard back control remains visible below the hotel header',
      );
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'pwa-draft.png') });
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      const wizardTitleBounds = await page.getByRole('heading', { level: 1 }).boundingBox();
      // Two guests answer how the group pays before the QR: nothing is assumed, and a press with no answer stays here.
      const paymentTitle = page.getByRole('heading', { name: 'Đoàn của bạn thanh toán thế nào?', exact: true });
      const createQr = page.getByRole('button', { name: 'Tạo mã QR', exact: true });
      const paymentChoice = (name) => page.getByRole('radio', { name, exact: true });
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await paymentTitle.waitFor();
      await page.getByText('Lễ tân sẽ xác nhận lại với bạn khi nhận phòng.', { exact: true }).waitFor();
      assert.equal(await page.getByRole('radio').count(), 3, 'exactly three ways of paying');
      assert.equal(await page.getByRole('radio', { checked: true }).count(), 0, 'nothing is preselected');
      assert.doesNotMatch((await page.locator('[data-pwa-shell]').innerText()).toLowerCase(), /folio/);
      await page.locator('svg[data-checkin-scene="payment-group"]').waitFor();
      await capture('14-payment-empty');
      assert.equal(await createQr.isEnabled(), true, 'the button is never locked for a missing answer');
      await createQr.click();
      await page.getByText('Vui lòng chọn một mục.', { exact: true }).waitFor();
      assert.equal(await paymentTitle.count(), 1);
      assert.equal(requests.filter((r) => r.method === 'POST').length, 0, 'no way of paying, nothing sent');
      await capture('15-payment-refused');
      for (const [name, scene] of [
        ['Trả chung - toàn phần', 'payment-shared-all'],
        ['Trả riêng', 'payment-separate'],
        ['Trả chung - lưu trú', 'payment-shared-stay'],
      ]) {
        await paymentChoice(name).click();
        assert.equal(await paymentChoice(name).getAttribute('aria-checked'), 'true');
        assert.equal(await page.getByRole('radio', { checked: true }).count(), 1);
        assert.equal(await page.getByText('Vui lòng chọn một mục.', { exact: true }).count(), 0);
        // Only a phone too short for all three scrolls them; `capture` proves they fit a normal one without scrolling.
        await verifyScene(scene, 7, 'Tạo mã QR', { allowedScrollRegions: ['[data-testid="payment-choices"]'] });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      }
      await capture('16-payment-chosen');
      // A guest alone is not a group: removing the last companion from here leaves nothing to answer, and adding one back
      // finds the answer still there. Two people fit one page once the list has measured itself: no pager to walk.
      await expandMembers();
      await page.getByRole('button', { name: 'Kim Min-ji', exact: true }).waitFor();
      await openPerson('Kim Min-ji');
      await page.getByRole('button', { name: 'Kim Min-ji', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Thông tin thành viên', exact: true })
        .getByRole('button', { name: 'Tùy chọn Kim Min-ji', exact: true })
        .click();
      await page.getByRole('menuitem', { name: 'Xóa', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Xóa thành viên khỏi đoàn?', exact: true })
        .getByRole('button', { name: 'Xóa thành viên', exact: true })
        .click();
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      await page.getByRole('button', { name: 'Hoàn tất và tạo QR', exact: true }).waitFor();
      assert.equal(await paymentTitle.count(), 0);
      await expandMembers();
      await addPerson();
      await fill('member-0', 'Kim Min-ji', 'M12345678', 'Hàn Quốc');
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await paymentTitle.waitFor();
      assert.equal(await paymentChoice('Trả chung - lưu trú').getAttribute('aria-checked'), 'true');
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await page.getByRole('heading', { name: 'Sẵn sàng nhận mã QR', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await createQr.click();
      await createQr.waitFor();
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      await createQr.click();
      await page.getByText('AB12CD', { exact: true }).waitFor();
      assert.equal(requests.filter((r) => r.method === 'POST').length, 2);
      assert.equal(acceptedPosts, 1);
      assert.equal(submitted.members.length, 1);
      assert.equal(submitted.paymentMode, 'SHARED_STAY');
      assert.equal(submitted.preferredRoomTypeId, 'hotel-family');
      assert.equal(submitted.purpose, 'other');
      assert.equal(submitted.purposeDetail, 'Tham gia sự kiện cộng đồng');
      assert.equal(submitted.representative.fullName, 'Nguyễn An');
      assert.equal(submitted.members[0].fullName, 'Kim Min-ji');
      assert.equal(submitted.representative.nationality, 'VN');
      assert.equal(submitted.members[0].nationality, 'KR');
      assert.equal(submitted.members[0].documentType, 'passport');
      assert.equal(await page.getByRole('textbox').count(), 0, 'submitted receipt is read-only');
      await page.getByRole('tab', { name: /Thành viên/ }).click();
      await page.getByRole('button', { name: /^Đoàn AB12CD/ }).waitFor();
      await capture('11-submitted-members');
      const submittedGroup = page.getByRole('button', { name: /^Đoàn AB12CD/ });
      await submittedGroup.click();
      assert.equal(await submittedGroup.getAttribute('aria-expanded'), 'false');
      await capture('13-group-collapsed');
      await submittedGroup.click();
      assert.equal(
        await page.getByRole('button', { name: 'Thêm người đi cùng', exact: true }).count(),
        0,
        'submitted roster has no unsupported editing action',
      );
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      assert.equal(await page.getByRole('img', { name: 'Mã QR khai báo AB12CD' }).count(), 1);
      const receiptTitleBounds = await page
        .getByRole('heading', { name: 'Đưa mã cho lễ tân', exact: true })
        .boundingBox();
      assert.ok(
        wizardTitleBounds &&
          receiptTitleBounds &&
          Math.abs(
            wizardTitleBounds.y + wizardTitleBounds.height / 2 - receiptTitleBounds.y - receiptTitleBounds.height / 2,
          ) < 3,
        'receipt title keeps the wizard header alignment without a progress bar',
      );
      const resultActions = page.getByTestId('declaration-result-actions');
      assert.equal(await resultActions.getByRole('button').count(), 2, 'receipt actions share one group');
      const deleteButton = resultActions.getByRole('button', { name: 'Xóa dữ liệu trên thiết bị này', exact: true });
      assert.equal(
        await deleteButton.evaluate((node) => {
          const style = globalThis.getComputedStyle(node);
          return [style.borderTopColor, style.color].every((color) => {
            const channels = color.match(/[\d.]+/g)?.map(Number) ?? [];
            return channels[0] > channels[1] && channels[0] > channels[2];
          });
        }),
        true,
        'local data removal keeps both red outline and red text',
      );
      const handoffArt = page.locator('svg[data-checkin-scene="reception"]');
      await handoffArt.waitFor();
      const handoffBounds = await handoffArt.boundingBox();
      assert.ok(
        handoffBounds && handoffBounds.height >= 64 && handoffBounds.height <= 120,
        'handoff illustration is legible above the code',
      );
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
        await resultActions.getByRole('button', { name: 'Thông tin lưu trú', exact: true }).click();
        const stayDetails = page.getByRole('dialog', { name: 'Thông tin lưu trú', exact: true });
        await stayDetails.getByText('Phòng Gia Đình Sông Hàn', { exact: true }).waitFor();
        await assertPwaFitsViewport(page);
        await capture(`receipt-stay-details-${width}`);
        await stayDetails.getByRole('button', { name: 'Đóng', exact: true }).click();
      }
      assert.equal(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        true,
      );
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'pwa-receipt-vi.png') });
      for (const width of [320, 768]) {
        await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
        await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
        assert.equal(
          await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
          true,
        );
        await assertPwaFitsViewport(page);
        const qrBounds = await page.getByRole('img', { name: 'Mã QR khai báo AB12CD' }).boundingBox();
        assert.ok(
          qrBounds && qrBounds.width >= 160,
          'the guest handoff code remains large enough in the fitted screen',
        );
        await page.screenshot({
          animations: 'disabled',
          path: resolve(directory, `pwa-receipt-dark-${width}.png`),
        });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: 'light' });

      const manifestIdentity = [];
      const checkManifest = async (lang) => {
        await page.waitForFunction(
          (lang) => globalThis.document.querySelector('link[rel="manifest"]')?.href.includes(`lang=${lang}`),
          lang,
        );
        assert.equal(await page.locator('link[rel="manifest"]').count(), 1);
        const href = await page.locator('link[rel="manifest"]').getAttribute('href');
        const response = await page.request.get(new URL(href, page.url()).href);
        const manifest = await response.json();
        assert.equal(manifest.lang, lang);
        assert.equal(response.headers()['content-type'], 'application/manifest+json');
        assert.equal(
          manifest.description,
          { vi: 'Gọi dịch vụ trong kỳ lưu trú', en: 'Request services during your stay', ko: '투숙 중 서비스 요청' }[
            lang
          ],
        );
        manifestIdentity.push(manifest.id);
      };
      await checkManifest('vi');
      await selectPwaLanguage(page, 'en');
      await page.getByRole('heading', { name: 'Show the code at reception', exact: true }).waitFor();
      await checkManifest('en');
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'pwa-receipt-en.png') });
      await selectPwaLanguage(page, 'ko');
      await checkManifest('ko');
      assert.equal(new Set(manifestIdentity).size, 1);
      await page.screenshot({ animations: 'disabled', path: resolve(directory, 'pwa-receipt-ko.png') });
      await page.reload();
      await page.getByText('AB12CD', { exact: true }).waitFor();
      assert.equal(requests.filter((r) => r.method === 'POST').length, 2, 'reopening does not resubmit');
      assert.equal(
        await page.evaluate(() =>
          JSON.stringify({ ...globalThis.localStorage, ...globalThis.sessionStorage }).includes('001190'),
        ),
        false,
      );
      await page.evaluate(() => globalThis.history.pushState({}, '', '/checkin?accommodation=other-hotel'));
      await page.getByText('Hotel Replacement', { exact: true }).waitFor();
      assert.equal(await page.getByText('AB12CD', { exact: true }).count(), 0);
      assert.equal(await page.getByText('Nguyễn An', { exact: true }).count(), 0);
      assert.equal(await page.getByText('Kim Min-ji', { exact: true }).count(), 0);
      assert.equal(requests.filter((r) => r.method === 'POST').length, 2);
      await page.evaluate(() => globalThis.history.pushState({}, '', '/checkin?accommodation=hotel'));
      await page.getByText('AB12CD', { exact: true }).waitFor();
      // Optional decisions can be explicitly skipped, even after a prior choice. Every core step remains required.
      await selectPwaLanguage(page, 'vi');
      await pwaLanguageTrigger(page).waitFor();
      await page.goto(`${origin}/checkin?accommodation=skip-hotel`);
      await acceptPwaTerms(page);
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Bỏ qua', exact: true }).count(), 0);
      // D1: dates cannot be skipped; pressing on explains the missing range.
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByText('Vui lòng chọn ngày nhận và trả phòng.', { exact: true }).waitFor();
      await page.getByRole('button', { name: label(date), exact: true }).click();
      if (date.slice(0, 7) !== tomorrow.slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).click();
      await page.getByRole('button', { name: label(tomorrow), exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Bỏ qua', exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.locator('[role="progressbar"][aria-valuenow="2"]').waitFor();
      await page.getByRole('combobox', { name: 'Mục đích lưu trú', exact: true }).click();
      await page.getByRole('option', { name: 'Du lịch', exact: true }).click();
      await next();
      // On both optional questions, Next with no selection is a valid skip.
      await next();
      await page.locator('[role="progressbar"][aria-valuenow="4"]').waitFor();
      await next();
      await page.getByRole('button', { name: 'Nhập tay / dùng hộ chiếu', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await page.getByRole('combobox', { name: 'Bạn đặt phòng qua đâu?', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      assert.equal(
        (await page.getByRole('combobox', { name: 'Chọn hạng phòng', exact: true }).innerText()).trim(),
        'Nhờ lễ tân tư vấn',
      );
      await page.getByRole('combobox', { name: 'Chọn hạng phòng', exact: true }).click();
      await page.getByRole('option', { name: /Phòng Gia Đình Sông Hàn/ }).click();
      await page.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await page.getByRole('combobox', { name: 'Bạn đặt phòng qua đâu?', exact: true }).click();
      await page.getByRole('option', { name: 'Booking.com', exact: true }).click();
      await page.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Bỏ qua', exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Nhập tay / dùng hộ chiếu', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      assert.equal(
        await page.locator('#representative-address').count(),
        0,
        'empty identity cannot advance to contact',
      );
      const invalidFields = page.locator('[data-declaration-error="true"]');
      assert.equal(await invalidFields.count(), 1, 'the current required question explains its error inline');
      assert.equal(await page.locator('#representative-fullName').getAttribute('aria-invalid'), 'true');
      // The refused press focuses the field once its error has painted, a frame after the press.
      await vi.waitFor(async () =>
        assert.equal(
          await page.locator('#representative-fullName').evaluate((node) => node === globalThis.document.activeElement),
          true,
        ),
      );
      assert.equal(await page.locator('[data-toast-layer] [data-state="open"]').count(), 0);
      assert.equal(
        await page
          .locator('#representative-fullName')
          .evaluate((node) =>
            Boolean(globalThis.document.getElementById(node.getAttribute('aria-describedby'))?.textContent),
          ),
        true,
      );
      await capture('validation-identity-inline');
      await page.setViewportSize({ width: 320, height: 568 });
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await capture('validation-identity-inline-dark-320');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });

      // An iOS keyboard shrinks only the visual viewport: the declaration keeps its full height and the field stays on screen.
      await assertFieldStaysVisibleWithShrunkViewport(page, '#representative-fullName', {
        screenshot: resolve(directory, 'manual-fullname-focused-390.png'),
      });
      await page.locator('#representative-fullName').fill('Khách Bỏ Qua');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      assert.equal(
        await page.locator('#representative-address').count(),
        0,
        'name alone cannot bypass birth date/document validation',
      );
      await question('birth').waitFor();
      await next();
      assert.equal(await page.locator('#representative-dateOfBirth').getAttribute('aria-invalid'), 'true');
      await chooseBirth();
      await next();
      await question('profile').waitFor();
      await next();
      await question('document').waitFor();
      await next();
      assert.equal(await page.locator('#representative-documentNumber').getAttribute('aria-invalid'), 'true');
      await assertFieldStaysVisibleWithShrunkViewport(page, '#representative-documentNumber', {
        screenshot: resolve(directory, 'manual-document-focused-390.png'),
      });
      await page.locator('#representative-documentNumber').fill('079190556677');
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Bỏ qua', exact: true }).count(), 0);
      await page.getByRole('button', { name: /^Lưu thông tin(?: người này)?$/ }).click();
      await page.locator('#representative-address').waitFor();
      await assertFieldStaysVisibleWithShrunkViewport(page, '#representative-address', {
        screenshot: resolve(directory, 'manual-address-focused-390.png'),
      });
      await page.locator('#representative-address').fill('Địa chỉ kiểm thử');
      await page.getByRole('button', { name: /^Lưu thông tin(?: người này)?$/ }).click();
      assert.equal(await page.getByRole('button', { name: 'Bỏ qua', exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Tôi đi một mình', exact: true }).click();
      await page.getByRole('button', { name: 'Hoàn tất và tạo QR', exact: true }).click();
      // The QR replaces the form in one step: while the new declaration is read, the form keeps its pending button
      // and no loader or deletion action flashes in between.
      await page.getByRole('button', { name: 'Đang gửi…', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Xóa dữ liệu trên thiết bị này', exact: true }).count(), 0);
      await page.getByText('SKIP12', { exact: true }).waitFor();
      assert.equal(skipPosts, 1);
      assert.equal(Object.hasOwn(submitted, 'paymentMode'), false, 'one guest is never asked how a group pays');
      assert.equal(
        Object.hasOwn(submitted, 'preferredRoomTypeId'),
        false,
        'skipping room clears an earlier preference',
      );
      assert.ok(
        submitted.otaSource == null,
        'skipping channel preserves missing information rather than inventing a source',
      );
      assert.notEqual(submitted.otaSource, 'not_online');
      assert.notEqual(submitted.otaSource, 'other');
      assert.equal(submitted.purpose, 'leisure');
      await capture('skip-room-channel-receipt');
      const peer = await page.context().newPage();
      await peer.route('**/api/guest/public/**', (route) =>
        route.fulfill({
          json: new URL(route.request().url()).pathname.endsWith('/options')
            ? {
                accommodationName: 'Sông Hàn Boutique',
                today: date,
                maxCheckInDate: tomorrow,
                asksGroupPayment: true,
                roomTypes: [],
              }
            : latestReceipt,
        }),
      );
      await installGuestSessionFixture(peer);
      await peer.goto(`${origin}/checkin?accommodation=skip-hotel`);
      await peer.getByText('SKIP12', { exact: true }).waitFor();
      await page.bringToFront();
      // Local erasure is explicit, cancellable, scoped, and honest when browser storage refuses removal.
      const removeLocal = page.getByRole('button', { name: 'Xóa dữ liệu trên thiết bị này', exact: true });
      await removeLocal.click();
      const eraseDialog = page.getByRole('dialog', { name: 'Xóa bản khai báo khỏi thiết bị?', exact: true });
      await eraseDialog.waitFor();
      await capture('delete-confirmation');
      await page.keyboard.press('Escape');
      await eraseDialog.waitFor({ state: 'hidden' });
      assert.equal(await removeLocal.evaluate((node) => node === globalThis.document.activeElement), true);
      await page.getByText('SKIP12', { exact: true }).waitFor();
      await page.evaluate(() => {
        globalThis.__originalStorageRemove = globalThis.Storage.prototype.removeItem;
        globalThis.Storage.prototype.removeItem = function (key) {
          if (key === 'stayflow-guest:checkin-group:skip-hotel')
            throw new globalThis.DOMException('Blocked deletion fixture', 'SecurityError');
          return globalThis.__originalStorageRemove.call(this, key);
        };
      });
      await removeLocal.click();
      await eraseDialog.getByRole('button', { name: 'Xóa bản khai báo này', exact: true }).click();
      await eraseDialog.getByText('Chưa xóa được dữ liệu trên thiết bị. Vui lòng thử lại.', { exact: true }).waitFor();
      await capture('delete-storage-error');
      assert.equal(
        await page.evaluate(() => globalThis.localStorage.getItem('stayflow-guest:checkin-group:skip-hotel') !== null),
        true,
      );
      await page.evaluate(() => {
        globalThis.Storage.prototype.removeItem = globalThis.__originalStorageRemove;
      });
      await eraseDialog.getByRole('button', { name: 'Xóa bản khai báo này', exact: true }).click();
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).waitFor();
      assert.equal(await page.getByText('SKIP12', { exact: true }).count(), 0);
      await peer.getByRole('button', { name: 'Bắt đầu', exact: true }).waitFor();
      assert.equal(
        await peer.getByText('SKIP12', { exact: true }).count(),
        0,
        'other open tabs discard the same declaration after local removal',
      );
      await peer.close();

      assert.equal(
        await page.evaluate(() => globalThis.localStorage.getItem('stayflow-guest:checkin-group:skip-hotel')),
        null,
      );
      assert.equal(
        await page.evaluate(() => globalThis.localStorage.getItem('stayflow-guest:checkin-group:hotel') !== null),
        true,
      );
      assert.equal(
        await page.evaluate(() => globalThis.localStorage.getItem('stayflow-guest:terms-acknowledgment') !== null),
        true,
      );
      assert.equal(
        requests.some((request) => request.method === 'DELETE'),
        false,
        'local clearing never deletes a server declaration',
      );
      await page.reload();
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).waitFor();
      assert.equal(
        await page.getByText('SKIP12', { exact: true }).count(),
        0,
        'cleared declaration cannot restore on reload',
      );
      await capture('delete-return-welcome');

      assert.deepEqual(errors, []);
      // The submission whose response is lost on purpose is the one failure the app counts.
      await expect.poll(() => reports).toEqual(['network']);
      assert.equal(animationProofs.length, 9);
      await writeFile(
        resolve(directory, 'six-step-animation-proof.json'),
        JSON.stringify(
          {
            passed: true,
            buildId: await readFile(resolve('app/pwa/.next/BUILD_ID'), 'utf8')
              .then((value) => value.trim())
              .catch(() => null),
            scenes: animationProofs,
          },
          null,
          2,
        ),
      );
      console.log(
        JSON.stringify(
          {
            passed: true,
            postCount: acceptedPosts + skipPosts,
            optionalDecisionsSkipped: true,
            memberCount: submitted.members.length,
            readOnly: true,
            noPersonalStorage: true,
            languages: 3,
            requests: requests.map((r) => r.method),
          },
          null,
          2,
        ),
      );
    } catch (error) {
      await page.screenshot({ path: resolve(directory, 'diagnostic-failure.png') });
      throw error;
    } finally {
      if (recordTour) {
        const video = page.video();
        await page.context().close();
        if (video) await video.saveAs(resolve(directory, 'onboarding-tour.webm'));
      }
      await browser.close();
    }
  },
  180000,
);

it.runIf(enabled)(
  'styles the opening screen before its scripts load, sending the design system once',
  async () => {
    const url = `${origin}/checkin?accommodation=hotel`;
    // Every copy of the Tamagui design system starts with this rule; a slow phone parses each one.
    const html = await (await fetch(url)).text();
    assert.equal(html.split('._ovs-contain {overscroll-behavior:contain;}').length - 1, 1);
    const browser = await chromium.launch(browserOptions());
    try {
      // A slow network shows the server HTML alone: its spinner keeps a small size and spins instead of filling the screen.
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
      await page.goto(url);
      const spinner = page.getByRole('progressbar').first();
      const box = await spinner.locator('svg').boundingBox();
      assert.ok(box && box.width <= 48 && box.height <= 48, `spinner ${JSON.stringify(box)}`);
      assert.notEqual(
        await spinner
          .locator('div')
          .first()
          .evaluate((node) => globalThis.getComputedStyle(node).animationName),
        'none',
      );
    } finally {
      await browser.close();
    }
  },
  60000,
);

it.runIf(process.env.FE_CHECKIN_BROWSER_TEST === '1')(
  'adopts a direct guest JWT without showing a false expired-session notice',
  async () => {
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const token = `header.${claims}.signature`;
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/notification/guest-web-push/config')
        return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
      if (path === '/api/notification/guest-web-push/acknowledgements') return route.fulfill({ status: 204 });
      if (path === '/api/authentication/me')
        return route.fulfill({
          json: {
            type: 'GUEST',
            id: 'stay',
            accommodationId: 'hotel',
            email: null,
            name: null,
            roleCodes: [],
            permissionCodes: [],
            accommodationName: 'Khách sạn Demo',
            roomCode: '304',
          },
        });
      if (path === '/api/communication/accommodations/hotel/channels')
        return route.fulfill({ json: { items: [], nextAfterId: null } });
      if (path === '/api/booking/guest/checkout-request') return route.fulfill({ status: 204 });
      if (path === '/api/task/accommodations/hotel/tasks')
        return route.fulfill({ json: { items: [], page: 0, size: 20, hasNext: false } });
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND', message: path } });
    });
    try {
      await installGuestSessionFixture(page);
      await page.goto(`${origin}/#access_token=${token}`);
      await page.getByRole('heading', { name: 'Trước khi sử dụng dịch vụ', exact: true }).waitFor();
      assert.equal(await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Đồng ý và tiếp tục', exact: true }).isEnabled(), true);
      await page.screenshot({ path: resolve(directory, 'terms-stay-gate.png') });
      await acceptPwaTerms(page, { stay: true });
      await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Thoát', exact: true }).waitFor();
      assert.equal(new URL(page.url()).hash, '');
      assert.equal(
        await page
          .getByText('Phiên sử dụng đã kết thúc. Vui lòng quét lại mã QR còn hiệu lực.', { exact: true })
          .count(),
        0,
      );
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
  120000,
);

it.runIf(enabled)(
  'tracks rotated QR corners, rejects unrelated codes and verifies a scanned stay credential',
  async () => {
    const { createRequire } = await import('node:module');
    const { QRCodeWriter, BarcodeFormat } = createRequire(resolve('packages/ui/package.json'))('@zxing/library');
    const claims = Buffer.from(
      JSON.stringify({ sub: 'stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const token = `header.${claims}.signature`;
    const matrices = ['https://example.test/not-a-stay', token].map((raw) => {
      const matrix = new QRCodeWriter().encode(raw, BarcodeFormat.QR_CODE, 320, 320, new Map());
      const dots = [];
      for (let y = 0; y < matrix.getHeight(); y++)
        for (let x = 0; x < matrix.getWidth(); x++) if (matrix.get(x, y)) dots.push([x, y]);
      return dots;
    });
    const browser = await chromium.launch(browserOptions());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let verified = 0;
    await page.addInitScript(
      ({ matrices }) => {
        delete globalThis.window.BarcodeDetector;
        globalThis.window.vibrations = [];
        globalThis.navigator.vibrate = (duration) => {
          globalThis.window.vibrations.push(duration);
          return true;
        };
        globalThis.window.qrIndex = 0;
        globalThis.window.cameraTracks = [];
        globalThis.navigator.mediaDevices.getUserMedia = async () => {
          const canvas = globalThis.document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 640;
          const ctx = canvas.getContext('2d');
          const draw = () => {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, 640, 640);
            ctx.translate(320, 320);
            ctx.rotate(Math.PI / 10);
            ctx.translate(-160, -160);
            ctx.fillStyle = 'black';
            for (const [x, y] of matrices[globalThis.window.qrIndex]) ctx.fillRect(x, y, 1, 1);
          };
          draw();
          const stream = canvas.captureStream(10);
          const timer = globalThis.window.setInterval(() => {
            if (stream.getTracks().every((track) => track.readyState === 'ended'))
              globalThis.window.clearInterval(timer);
            else draw();
          }, 100);
          globalThis.window.cameraTracks.push(...stream.getTracks());
          return stream;
        };
      },
      { matrices },
    );
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/notification/guest-web-push/config')
        return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
      if (path === '/api/notification/guest-web-push/acknowledgements') return route.fulfill({ status: 204 });
      if (path === '/api/authentication/me') {
        verified++;
        return route.fulfill({
          json: {
            type: 'GUEST',
            id: 'stay',
            accommodationId: 'hotel',
            email: null,
            name: null,
            roleCodes: [],
            permissionCodes: [],
            accommodationName: 'Khách sạn Demo',
            roomCode: '304',
          },
        });
      }
      if (path === '/api/communication/accommodations/hotel/channels')
        return route.fulfill({ json: { items: [], nextAfterId: null } });
      if (path === '/api/booking/guest/checkout-request') return route.fulfill({ status: 204 });
      if (path === '/api/task/accommodations/hotel/tasks')
        return route.fulfill({ json: { items: [], page: 0, size: 20, hasNext: false } });
      return route.fulfill({ status: 404, json: { code: 'FIXTURE_NOT_FOUND', message: path } });
    });
    try {
      await installGuestSessionFixture(page, {
        onEstablish: () => {
          verified++;
        },
      });
      await page.goto(origin);
      await page.getByRole('button', { name: 'Quét mã QR', exact: true }).click();
      await page
        .getByText('Mã QR này không được hỗ trợ. Hãy quét mã QR khách sạn hoặc mã QR phòng do lễ tân cung cấp.', {
          exact: true,
        })
        .waitFor();
      assert.deepEqual(await page.evaluate(() => globalThis.window.vibrations), []);
      assert.equal(verified, 0, 'unrelated QR never authenticates');
      assert.equal(await page.getByText('Đang tìm mã QR…', { exact: true }).count(), 0);
      assert.equal(
        await page.evaluate(() => globalThis.window.cameraTracks.every((track) => track.readyState === 'ended')),
        true,
      );
      await page.setViewportSize({ width: 844, height: 390 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.evaluate(() => {
        globalThis.window.qrIndex = 1;
      });
      // Record the moving corners and their settled geometry before navigation,
      // rather than making two browser calls that can straddle the successful transition.
      await page.evaluate(() => {
        globalThis.window.acceptedQrGeometry = null;
        globalThis.window.acceptedQrSamples = [];
        globalThis.window.acceptedQrGeometryComplete = false;
        const observer = new globalThis.MutationObserver(() => {
          const svg = globalThis.document.querySelector('[data-qr-outline=accepted]');
          if (!svg) {
            if (globalThis.window.acceptedQrGeometry) {
              globalThis.window.acceptedQrGeometryComplete = true;
              observer.disconnect();
            }
            return;
          }
          // Ignore teardown/layout-hidden mutations; only retain geometry actually visible to guests.
          if (!svg.isConnected || svg.clientWidth <= 0 || svg.clientHeight <= 0) return;
          globalThis.window.acceptedQrGeometry = {
            width: svg.clientWidth,
            height: svg.clientHeight,
            points: Array.from(svg.querySelectorAll('path')).map((path) =>
              path
                .getAttribute('d')
                .match(/L([\d.e+-]+),([\d.e+-]+)/)
                .slice(1)
                .map(Number),
            ),
          };
          globalThis.window.acceptedQrSamples.push(globalThis.window.acceptedQrGeometry.points);
        });
        globalThis.window.acceptedQrObserver = observer;
        observer.observe(globalThis.document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-qr-outline', 'd', 'viewBox'],
        });
      });
      await page.getByRole('button', { name: 'Quét mã QR', exact: true }).click();
      await page.waitForFunction(() => globalThis.window.acceptedQrGeometryComplete, undefined, { timeout: 30000 });
      const geometry = await page.evaluate(() => globalThis.window.acceptedQrGeometry);
      assert.equal(geometry.points.length, 4, 'all four accepted QR corners are captured');
      const samples = await page.evaluate(() => globalThis.window.acceptedQrSamples);
      const first = samples[0][0],
        last = geometry.points[0];
      assert.ok(Math.hypot(first[0] - last[0], first[1] - last[1]) > 5, 'guide moves toward the detected QR');
      assert.ok(
        samples.some(
          ([point]) =>
            Math.hypot(point[0] - first[0], point[1] - first[1]) > 1 &&
            Math.hypot(point[0] - last[0], point[1] - last[1]) > 1,
        ),
        'corners animate through intermediate positions instead of snapping',
      );
      const dots = matrices[1];
      const min = Math.min(...dots.map(([x]) => x));
      const max = Math.max(...dots.map(([x]) => x)) + 1;
      const scale = Math.max(geometry.width / 640, geometry.height / 640);
      const expected = [
        [min, min],
        [max, min],
        [max, max],
        [min, max],
      ].map(([x, y]) => {
        const angle = Math.PI / 10;
        const rx = 320 + (x - 160) * Math.cos(angle) - (y - 160) * Math.sin(angle);
        const ry = 320 + (x - 160) * Math.sin(angle) + (y - 160) * Math.cos(angle);
        return [rx * scale + (geometry.width - 640 * scale) / 2, ry * scale + (geometry.height - 640 * scale) / 2];
      });
      geometry.points.forEach(([x, y], index) => {
        assert.ok(
          Math.hypot(x - expected[index][0], y - expected[index][1]) < 8,
          `overlay matches actual rotated stay QR in landscape: corner=${index}, actual=${JSON.stringify([x, y])}, expected=${JSON.stringify(expected[index])}, viewport=${geometry.width}x${geometry.height}`,
        );
      });
      await page.screenshot({ path: resolve(directory, 'stay-qr-rotated-landscape.png'), fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      assert.deepEqual(await page.evaluate(() => globalThis.window.vibrations), [40]);
      await page.screenshot({ path: resolve(directory, 'stay-qr-detected.png') });
      await page.getByRole('button', { name: 'Thoát', exact: true }).waitFor();
      assert.equal(verified, 1);
      assert.equal(
        await page.evaluate(() => globalThis.window.cameraTracks.every((track) => track.readyState === 'ended')),
        true,
      );
      assert.deepEqual(errors, []);
    } finally {
      try {
        await page.evaluate(() => {
          globalThis.window.acceptedQrObserver?.disconnect();
          delete globalThis.window.acceptedQrObserver;
          delete globalThis.window.acceptedQrGeometry;
          delete globalThis.window.acceptedQrGeometryComplete;
        });
      } finally {
        await browser.close();
      }
    }
  },
  120000,
);
