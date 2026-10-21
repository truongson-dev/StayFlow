import { installGuestSessionFixture } from './pwa-session-fixture.mjs';
import { acceptPwaTerms, assertPwaFitsViewport } from './pwa-browser-controls.mjs';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { afterAll, beforeAll, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { startPwaComponentHost } from './pwa-host';
const enabled = process.env.FE_CHECKIN_BROWSER_TEST === '1';
const recordTour = process.env.FE_PWA_UX_RECORD === '1';
const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/citizen-camera-browser');
let host;
beforeAll(async () => {
  if (!enabled) return;
  await mkdir(directory, { recursive: true });
  host = process.env.FE_CHECKIN_BROWSER_URL
    ? { origin: process.env.FE_CHECKIN_BROWSER_URL, stop: async () => undefined }
    : await startPwaComponentHost();
}, 35000);
afterAll(async () => host?.stop());
/** Real Chromium camera input; only synthetic identity fields, no getUserMedia or decoder replacement. */
async function cameraVideo(path) {
  const { QRCodeWriter, BarcodeFormat, EncodeHintType } = createRequire(resolve('packages/ui/package.json'))(
    '@zxing/library',
  );
  const raw = '079190000123||Khách Thử Camera|25011990|Nam|12 Trần Phú, Đà Nẵng|01012021';
  const frames = ['', 'https://example.test/not-an-identity', raw].map((payload) => {
    const y = Buffer.alloc(640 * 480, 235);
    if (payload) {
      const matrix = new QRCodeWriter().encode(
        payload,
        BarcodeFormat.QR_CODE,
        256,
        256,
        new Map([[EncodeHintType.CHARACTER_SET, 'UTF-8']]),
      );
      for (let row = 0; row < matrix.getHeight(); row++)
        for (let col = 0; col < matrix.getWidth(); col++)
          if (matrix.get(col, row)) y[(row + 112) * 640 + col + 192] = 16;
    }
    return Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc((640 * 480) / 2, 128)]);
  });
  const sequence = [Buffer.from('YUV4MPEG2 W640 H480 F10:1 Ip A1:1 C420jpeg\n')];
  [50, 25, 45].forEach((count, i) => {
    for (let frame = 0; frame < count; frame++) sequence.push(frames[i]);
  });
  await writeFile(path, Buffer.concat(sequence));
}
it.runIf(enabled)(
  'opens a real camera stream, rejects unrelated QR and decodes a synthetic CCCD through the bundled worker',
  async () => {
    const source = resolve(directory, 'synthetic-citizen-camera.y4m');
    await cameraVideo(source);
    const browser = await chromium.launch({
      ...browserOptions(),
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        `--use-file-for-fake-video-capture=${source}`,
      ],
    });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'vi-VN',
      permissions: ['camera'],
      ...(recordTour ? { recordVideo: { dir: directory, size: { width: 390, height: 844 } } } : {}),
    });
    const page = await context.newPage();
    const errors = [],
      workers = [],
      posts = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('worker', (worker) => workers.push(worker.url()));
    page.on('request', (request) => {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method()))
        posts.push({ method: request.method(), path: new URL(request.url()).pathname });
    });
    await page.addInitScript(() => {
      // Exercise the shipped WeChat worker. Worker/getUserMedia are untouched.
      delete globalThis.window.BarcodeDetector;
      globalThis.window.__cameraProofTracks = [];
      globalThis.window.__cameraProofFrames = [];
      globalThis.document.addEventListener(
        'playing',
        (event) => {
          const video = event.target;
          if (!(video instanceof globalThis.HTMLVideoElement) || !(video.srcObject instanceof globalThis.MediaStream))
            return;
          const tracks = video.srcObject.getVideoTracks();
          for (const track of tracks)
            if (!globalThis.window.__cameraProofTracks.includes(track))
              globalThis.window.__cameraProofTracks.push(track);
          globalThis.window.__cameraProofFrames.push({
            width: video.videoWidth,
            height: video.videoHeight,
            readyState: video.readyState,
            muted: video.muted,
            playsInline: video.playsInline,
            settings: tracks[0]
              ? {
                  width: tracks[0].getSettings().width,
                  height: tracks[0].getSettings().height,
                  frameRate: tracks[0].getSettings().frameRate,
                  facingMode: tracks[0].getSettings().facingMode ?? null,
                }
              : null,
          });
        },
        true,
      );
    });
    const date = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const label = (value) =>
      new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
    let submitted;
    await page.route('**/api/guest/public/**', (route) => {
      if (new URL(route.request().url()).pathname.endsWith('/options'))
        return route.fulfill({
          json: {
            accommodationName: 'Khách sạn kiểm thử camera',
            today: date,
            maxCheckInDate: tomorrow,
            asksGroupPayment: true,
            roomTypes: [],
          },
        });
      if (route.request().method() === 'POST') {
        submitted = route.request().postDataJSON();
        return route.fulfill({
          status: 201,
          json: { groupId: 'camera-group', code: 'CAM123', groupToken: 'camera-fixture-token' },
        });
      }
      return route.fulfill({
        json: {
          id: 'camera-group',
          code: 'CAM123',
          checkInDate: submitted.checkInDate,
          checkOutDate: submitted.checkOutDate,
          purpose: submitted.purpose,
          roomPreference: null,
          preferredRoomTypeId: null,
          preferredRoomTypeName: null,
          otaSource: submitted.otaSource ?? null,
          status: 'SUBMITTED',
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
          people: [submitted.representative, ...submitted.members].map((person, index) => ({
            id: `camera-person-${index}`,
            checkinGroupId: 'camera-group',
            role: index === 0 ? 'REPRESENTATIVE' : 'MEMBER',
            ageGroup: 'ADULT',
            gender: person.gender,
            birthYear: 1990,
            nationality: person.nationality,
            purged: false,
            anonymised: false,
            purgeAfter: null,
            person: { ...person, stayPurpose: submitted.purpose, stayPurposeDetail: submitted.purposeDetail },
          })),
        },
      });
    });
    let proof;
    try {
      await installGuestSessionFixture(page);
      await page.goto(`${host.origin}/checkin?accommodation=camera-hotel`);
      await acceptPwaTerms(page);
      await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await page.getByRole('button', { name: label(date), exact: true }).click();
      if (date.slice(0, 7) !== tomorrow.slice(0, 7))
        await page.getByRole('button', { name: 'Xem tháng sau', exact: true }).click();
      await page.getByRole('button', { name: label(tomorrow), exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('combobox', { name: 'Mục đích lưu trú', exact: true }).click();
      await page.getByRole('option', { name: 'Du lịch', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('combobox', { name: 'Bạn đặt phòng qua đâu?', exact: true }).click();
      await page.getByRole('option', { name: 'Đặt trực tiếp với khách sạn', exact: true }).click();
      await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await page.getByRole('button', { name: 'Quét CCCD / căn cước', exact: true }).click();
      await page.getByText('Đưa mặt có mã QR vào khung', { exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => globalThis.window.__cameraProofTracks.length),
        0,
        'guide does not acquire a camera',
      );
      assert.equal(
        await page.evaluate(() => globalThis.navigator.mediaDevices.getUserMedia.toString().includes('[native code]')),
        true,
        'native media API is not mocked',
      );
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '01-citizen-guide.png') });
      await page.getByRole('button', { name: 'Tôi hiểu rồi', exact: true }).click();
      const modal = page.getByRole('dialog', { name: 'Camera quét CCCD', exact: true });
      await modal.waitFor();
      await page.waitForFunction(
        () =>
          globalThis.window.__cameraProofFrames.length > 0 &&
          globalThis.window.__cameraProofTracks.some((track) => track.readyState === 'live'),
        undefined,
        { timeout: 10000 },
      );
      assert.equal(await modal.locator('video').count(), 1);
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '02-camera-live.png') });
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 568, height: 320 },
      ]) {
        await page.setViewportSize(viewport);
        // Wait for the JS corner transition and ResizeObserver, not only CSS animations.
        await page.waitForFunction(() => {
          const svg = globalThis.document.querySelector('dialog [data-qr-outline="searching"]');
          if (!svg) return false;
          const box = svg.getBBox();
          const frame = svg.viewBox.baseVal;
          return (
            Math.abs(box.x + box.width / 2 - frame.width / 2) < 1 &&
            Math.abs(box.y + box.height / 2 - frame.height / 2) < 1
          );
        });
        const bounds = await modal.evaluate((node) => {
          const rect = node.getBoundingClientRect();
          return {
            top: rect.top,
            bottom: rect.bottom,
            right: rect.right,
            viewportHeight: globalThis.innerHeight,
            viewportWidth: globalThis.innerWidth,
          };
        });
        assert.ok(bounds.top >= -1 && bounds.bottom <= bounds.viewportHeight + 1, 'camera modal stays inside viewport');
        assert.ok(bounds.right <= bounds.viewportWidth + 1, 'camera modal does not overflow horizontally');
        const manual = await modal.getByRole('button', { name: 'Nhập thông tin bằng tay', exact: true }).boundingBox();
        assert.ok(
          manual && manual.y + manual.height <= bounds.bottom,
          'manual fallback remains inside visible modal footer',
        );
        await page.screenshot({
          animations: 'disabled',
          path: resolve(directory, `02-camera-live-${viewport.width}x${viewport.height}.png`),
        });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await modal.getByRole('button', { name: 'Đóng', exact: true }).click();
      await modal.waitFor({ state: 'hidden' });
      assert.equal(
        await page.evaluate(() => globalThis.window.__cameraProofTracks.every((track) => track.readyState === 'ended')),
        true,
        'closing modal releases real capture',
      );
      // Observe brief painted acceptance in-page before capture starts. A screenshot may take
      // longer than that transition, so sequential Playwright locators can miss success.
      await page.evaluate(() => {
        globalThis.window.__cameraProofOutlines = [];
        const observer = new globalThis.MutationObserver(() => {
          const outline = globalThis.document.querySelector('dialog [data-qr-outline]');
          if (!outline || outline.clientWidth <= 0 || outline.clientHeight <= 0) return;
          const state = outline.getAttribute('data-qr-outline');
          if (state && globalThis.window.__cameraProofOutlines.at(-1) !== state)
            globalThis.window.__cameraProofOutlines.push(state);
        });
        observer.observe(globalThis.document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-qr-outline'],
        });
        globalThis.window.__cameraProofOutlineObserver = observer;
      });
      await page.getByRole('button', { name: 'Tôi hiểu rồi', exact: true }).click();
      await modal.waitFor();
      await modal.getByText('Đây chưa phải QR căn cước. Hãy hướng camera vào QR trên thẻ.', { exact: true }).waitFor();
      await modal.locator('[data-qr-outline="rejected"]').waitFor();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '03-unrelated-qr-rejected.png') });
      await page.waitForFunction(() => globalThis.window.__cameraProofOutlines.includes('accepted'));
      const outlines = await page.evaluate(() => {
        globalThis.window.__cameraProofOutlineObserver.disconnect();
        return globalThis.window.__cameraProofOutlines;
      });
      assert.ok(outlines.includes('rejected'), 'unrelated QR visibly rejected');
      assert.ok(outlines.includes('accepted'), 'identity QR visibly accepted');
      assert.ok(
        outlines.indexOf('rejected') < outlines.indexOf('accepted'),
        'unrelated QR is rejected before acceptance',
      );
      await writeFile(resolve(directory, '04-citizen-qr-detected.json'), JSON.stringify({ outlines }, null, 2));
      await modal.waitFor({ state: 'hidden' });
      // The real scan now lands on one editable review of all answers, without another question wizard.
      const review = page.locator('[data-scanned-review]');
      await review.waitFor();
      const reviewFields = [
        'fullName',
        'dateOfBirth',
        'gender',
        'nationality',
        'documentType',
        'documentNumber',
        'address',
      ];
      for (const field of reviewFields) {
        assert.equal(await review.locator(`[data-review-field="${field}"]`).count(), 1);
        assert.equal(await review.locator(`[data-review-field="${field}"]`).isVisible(), true);
      }
      assert.match(await review.locator('[data-review-field="fullName"]').innerText(), /KHÁCH THỬ CAMERA/);
      assert.match(await review.locator('[data-review-field="documentNumber"]').innerText(), /079190000123/);
      assert.match(
        await review.locator('[data-review-field="dateOfBirth"]').innerText(),
        /25\/01\/1990/,
        'QR birth date preserved as a civil date',
      );
      assert.match(await review.locator('[data-review-field="address"]').innerText(), /Trần Phú/i);
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '05-citizen-fields-decoded.png') });
      await page.setViewportSize({ width: 320, height: 568 });
      await page.waitForFunction(() => {
        const review = globalThis.document.querySelector('[data-scanned-review]');
        const save = [...globalThis.document.querySelectorAll('button')].find(
          (node) => node.textContent.trim() === 'Lưu thông tin',
        );
        if (!review || !save) return false;
        const fields = [...review.querySelectorAll('[data-review-field]')];
        const footer = save.getBoundingClientRect();
        return (
          fields.length === 7 &&
          fields.every((node) => {
            const box = node.getBoundingClientRect();
            return (
              box.width > 0 &&
              box.height > 0 &&
              box.top >= 0 &&
              box.left >= 0 &&
              box.right <= globalThis.innerWidth + 1 &&
              box.bottom <= footer.top + 1
            );
          }) &&
          footer.bottom <= globalThis.innerHeight + 1 &&
          globalThis.document.documentElement.scrollHeight <= globalThis.innerHeight + 1 &&
          globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1
        );
      });
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '06-citizen-all-info-320x568.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await review.getByRole('button', { name: 'Sửa Họ và tên', exact: true }).click();
      const nameEditor = page.getByRole('dialog', { name: 'Họ và tên', exact: true });
      await nameEditor.waitFor();
      assert.equal(await nameEditor.locator('#representative-fullName').inputValue(), 'KHÁCH THỬ CAMERA');
      await nameEditor.getByRole('button', { name: 'Xong', exact: true }).click();
      await nameEditor.waitFor({ state: 'hidden' });
      await review.getByRole('button', { name: 'Sửa Số giấy tờ', exact: true }).click();
      const documentEditor = page.getByRole('dialog', { name: 'Số giấy tờ', exact: true });
      await documentEditor.waitFor();
      const documentNumber = documentEditor.locator('#representative-documentNumber');
      assert.equal(await documentNumber.inputValue(), '079190000123');
      await documentNumber.fill('');
      await documentEditor.getByRole('button', { name: 'Xong', exact: true }).click();
      await documentEditor.waitFor({ state: 'hidden' });
      // A refused save stays on this overview and reopens the field editor with linked repair feedback.
      await page.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
      await documentEditor.waitFor();
      const documentError = page.locator('#representative-documentNumber-error');
      await documentError.waitFor();
      assert.equal(await documentNumber.getAttribute('aria-invalid'), 'true');
      assert.ok(
        (await documentNumber.getAttribute('aria-describedby')).includes('representative-documentNumber-error'),
      );
      assert.equal(await review.isVisible(), true);
      for (const field of reviewFields)
        assert.equal(await review.locator(`[data-review-field="${field}"]`).isVisible(), true);
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '07-citizen-review-inline-error.png') });
      await documentNumber.fill('079190000123');
      await documentError.waitFor({ state: 'detached' });
      await documentEditor.getByRole('button', { name: 'Xong', exact: true }).click();
      await documentEditor.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
      await page.getByRole('heading', { name: 'Bạn đi cùng ai không?', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Tôi đi một mình', exact: true }).click();
      await page.getByRole('heading', { name: 'Sẵn sàng nhận mã QR', exact: true }).waitFor();
      await page.locator('#declaration-panel-checkin').getByText('KHÁCH THỬ CAMERA', { exact: true }).waitFor();
      await page.screenshot({
        animations: 'disabled',
        path: resolve(directory, '08-citizen-person-saved-locally.png'),
      });
      assert.ok(workers.length > 0, 'actual locally bundled QR worker created');
      assert.equal(
        await page.evaluate(() => globalThis.window.__cameraProofTracks.every((track) => track.readyState === 'ended')),
        true,
        'successful decode releases camera tracks',
      );
      assert.deepEqual(posts, [], 'scan stays in an editable local draft, without identity upload');
      const duplicateNotice = page.getByRole('dialog', { name: 'Thành viên đã có', exact: true });
      async function scanSavedPersonAgain() {
        await page.getByRole('tab', { name: /Thành viên/ }).click();
        await page.getByRole('button', { name: 'Thêm người đi cùng', exact: true }).click();
        await page
          .getByRole('dialog', { name: 'Thêm người đi cùng', exact: true })
          .getByRole('button', { name: 'Quét CCCD / căn cước', exact: true })
          .click();
        await page.getByRole('button', { name: 'Tôi hiểu rồi', exact: true }).click();
        await duplicateNotice.waitFor({ timeout: 20000 });
        assert.equal(
          await page.evaluate(() =>
            globalThis.window.__cameraProofTracks.every((track) => track.readyState === 'ended'),
          ),
          true,
          'duplicate feedback releases every camera track while retaining only the static guide',
        );
        await duplicateNotice.getByText('Đã được thêm trước đó.', { exact: true }).waitFor();
        assert.equal(
          await page.locator('#member-0-fullName').count(),
          0,
          'duplicate decode never becomes a new-person editor',
        );
        assert.equal(
          await page.getByText('Chưa lưu', { exact: true }).count(),
          0,
          'duplicate decode creates no pending roster draft',
        );
        assert.deepEqual(posts, [], 'a repeated scan does not send guest data');
      }
      await scanSavedPersonAgain();
      await assertPwaFitsViewport(page);
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '09-duplicate-scan-notice.png') });
      await page.setViewportSize({ width: 320, height: 568 });
      await assertPwaFitsViewport(page);
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '09-duplicate-scan-notice-320.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await duplicateNotice.getByRole('button', { name: 'Xem thành viên', exact: true }).click();
      const memberDetails = page.getByRole('dialog', { name: 'Thông tin thành viên', exact: true });
      await memberDetails.waitFor();
      assert.equal(await memberDetails.getByRole('textbox').count(), 0, 'View member only displays saved information');
      await memberDetails.getByText('KHÁCH THỬ CAMERA', { exact: true }).waitFor();
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '10-duplicate-view-read-only.png') });
      await memberDetails.getByRole('button', { name: 'Đóng', exact: true }).click();
      await duplicateNotice.waitFor();
      await duplicateNotice.getByRole('button', { name: 'Xem thành viên', exact: true }).click();
      await memberDetails.getByRole('button', { name: 'Sửa', exact: true }).click();
      const editedName = 'KHÁCH THỬ CAMERA ĐÃ SỬA NGUYỄN TRẦN LÊ PHẠM HOÀNG HUỲNH VÕ ĐẶNG BÙI ĐỖ HỒ NGÔ DƯƠNG LÝ';
      assert.ok(editedName.length <= 120, 'the long synthetic name stays within the form contract');
      if (await review.isVisible()) {
        await review.getByRole('button', { name: 'Sửa Họ và tên', exact: true }).click();
        await nameEditor.locator('#representative-fullName').fill(editedName);
        await nameEditor.getByRole('button', { name: 'Xong', exact: true }).click();
      } else {
        await page.locator('#representative-fullName').fill(editedName);
        for (let index = 0; index < 6 && !(await page.locator('[data-person-question="address"]').count()); index++)
          await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await page.locator('[data-person-question="address"]').waitFor();
      }
      await page.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
      await page.getByRole('tab', { name: /Thành viên/ }).click();
      await page.getByRole('button', { name: editedName, exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'KHÁCH THỬ CAMERA', exact: true }).count(), 0);
      await scanSavedPersonAgain();
      const duplicateName = duplicateNotice.getByText(editedName, { exact: true });
      await duplicateName.waitFor();
      await page.setViewportSize({ width: 320, height: 568 });
      await assertPwaFitsViewport(page);
      assert.equal(
        await duplicateName.evaluate(
          (node) => node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1,
        ),
        true,
        'the duplicate card wraps the complete saved name without clipping',
      );
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '10-duplicate-long-name-320.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await duplicateNotice.getByRole('button', { name: 'Quét người khác', exact: true }).click();
      await duplicateNotice.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Tôi hiểu rồi', exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => globalThis.window.__cameraProofTracks.every((track) => track.readyState === 'ended')),
        true,
        'choosing another person returns to the guide without an unattended camera',
      );
      await page.screenshot({ animations: 'disabled', path: resolve(directory, '11-duplicate-scan-another.png') });
      await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await page.getByRole('tab', { name: 'Check-in', exact: true }).click();
      await page.getByRole('button', { name: 'Hoàn tất và tạo QR', exact: true }).click();
      await page.getByText('CAM123', { exact: true }).waitFor();
      assert.equal(posts.length, 1, 'only final submission mutates the server');
      assert.equal(submitted.representative.fullName, editedName, 'explicit edit updates the saved member');
      assert.equal(submitted.representative.documentNumber, '079190000123');
      assert.deepEqual(submitted.members, [], 'two repeated scans never append or leave a phantom companion');
      await page.screenshot({
        animations: 'disabled',
        path: resolve(directory, '12-duplicate-one-person-receipt.png'),
      });
      assert.deepEqual(errors, []);
      proof = await page.evaluate(() => ({
        secureContext: globalThis.window.isSecureContext,
        nativeGetUserMedia: globalThis.navigator.mediaDevices.getUserMedia.toString().includes('[native code]'),
        frames: globalThis.window.__cameraProofFrames,
        trackStates: globalThis.window.__cameraProofTracks.map((track) => track.readyState),
      }));
      await writeFile(
        resolve(directory, 'camera-proof.json'),
        JSON.stringify(
          {
            ...proof,
            workerUrls: workers,
            mutations: posts.length,
            postScanFlow: [
              'all-info-review',
              'group',
              'duplicate-notice',
              'read-only-member',
              'explicit-edit',
              'duplicate-scan-another',
              'final-receipt',
            ],
            scannedReviewFields: reviewFields,
            allInfoFits320x568: true,
            inlineDocumentErrorChecked: true,
            duplicateScanReadOnlyViewAndExplicitEditChecked: true,
            duplicateScanAnotherLeavesNoPhantomDraft: true,
            duplicateNoticeFits320x568WithLongName: true,
            finalSubmittedPeople: 1,
            physicalDevice: false,
            sourceCommit: process.env.FE_PROOF_COMMIT ?? null,
            buildId: (await readFile(resolve('app/pwa/.next/BUILD_ID'), 'utf8')).trim(),
            mechanism:
              'Chromium native fake Y4M camera → getUserMedia → HTMLVideoElement → crop zone → bundled WeChat WASM worker → CCCD parser → editable fields',
            result: 'passed',
          },
          null,
          2,
        ),
      );
    } finally {
      if (!proof)
        await page
          .screenshot({ path: resolve(directory, 'camera-failure.png'), fullPage: true })
          .catch(() => undefined);
      await context.close();
      if (recordTour) {
        await page.video().saveAs(resolve(directory, 'citizen-camera-proof.webm'));
        await rm(await page.video().path(), { force: true });
      }
      if (proof) await rm(resolve(directory, 'camera-failure.png'), { force: true });
      await browser.close();
    }
  },
  120000,
);
