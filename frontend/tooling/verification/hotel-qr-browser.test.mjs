import { installGuestSessionFixture, guestSessionPath, guestIdentity } from './pwa-session-fixture.mjs';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { afterAll, beforeAll, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { startPwaComponentHost } from './pwa-host';
import { writeQrCameraVideo } from './fake-camera-video.mjs';

const enabled = process.env.FE_CHECKIN_BROWSER_TEST === '1';
const recordTour = process.env.FE_PWA_UX_RECORD === '1';
const directory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/hotel-qr-browser');
let host;
beforeAll(async () => {
  if (!enabled) return;
  await mkdir(directory, { recursive: true });
  host = process.env.FE_CHECKIN_BROWSER_URL
    ? { origin: process.env.FE_CHECKIN_BROWSER_URL, stop: async () => undefined }
    : await startPwaComponentHost();
}, 35000);
afterAll(async () => host?.stop());

const hotelMissing = 'Không tìm thấy khách sạn hoặc khách sạn chưa nhận khai báo. Vui lòng xin lại mã QR từ lễ tân.';
const unsupported = 'Mã QR này không được hỗ trợ. Hãy quét mã QR khách sạn hoặc mã QR phòng do lễ tân cung cấp.';
const scenarios = [
  { name: 'valid-hotel', payload: () => `${host.origin}/checkin?accommodation=camera-hotel`, destination: 'hotel' },
  { name: 'missing-hotel', payload: () => `${host.origin}/checkin?accommodation=missing-hotel`, error: hotelMissing },
  { name: 'unsupported-qr', payload: () => 'https://example.test/unrelated-qr', error: unsupported },
  {
    name: 'stay-qr',
    payload: () => {
      const claims = Buffer.from(
        JSON.stringify({ sub: 'synthetic-stay', subject_type: 'GUEST', exp: Math.floor(Date.now() / 1000) + 3600 }),
      ).toString('base64url');
      return `fixture.${claims}.fixture`;
    },
    destination: 'stay',
  },
];

for (const scenario of scenarios)
  it.runIf(enabled)(
    `native QR camera handles ${scenario.name} without an indefinite spinner`,
    async () => {
      const videoPath = resolve(directory, `${scenario.name}.y4m`);
      await writeQrCameraVideo(videoPath, [
        { payload: '', frames: 10 },
        { payload: scenario.payload(), frames: 40 },
      ]);
      const browser = await chromium.launch({
        ...browserOptions(),
        args: [
          '--use-fake-device-for-media-stream',
          '--use-fake-ui-for-media-stream',
          `--use-file-for-fake-video-capture=${videoPath}`,
        ],
      });
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: 'vi-VN',
        permissions: ['camera'],
        ...(recordTour ? { recordVideo: { dir: directory, size: { width: 390, height: 844 } } } : {}),
      });
      const page = await context.newPage();
      const workers = [],
        errors = [],
        apiReads = [],
        mutations = [],
        releasedAtApi = [],
        cameraSnapshots = [];
      page.on('worker', (worker) => workers.push(worker.url()));
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('request', (request) => {
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) mutations.push(request.method());
      });
      await page.addInitScript(() => {
        delete globalThis.window.BarcodeDetector;
        globalThis.window.__hotelQrTracks = [];
        globalThis.window.__hotelQrFrames = [];
        globalThis.document.addEventListener(
          'playing',
          (event) => {
            const video = event.target;
            if (!(video instanceof globalThis.HTMLVideoElement) || !(video.srcObject instanceof globalThis.MediaStream))
              return;
            for (const track of video.srcObject.getVideoTracks())
              if (!globalThis.window.__hotelQrTracks.includes(track)) globalThis.window.__hotelQrTracks.push(track);
            globalThis.window.__hotelQrFrames.push({
              width: video.videoWidth,
              height: video.videoHeight,
              readyState: video.readyState,
            });
          },
          true,
        );
      });
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/notification/guest-web-push/config')
          return route.fulfill({ json: { enabled: false, applicationServerKey: null, subscribed: false } });
        if (path === '/api/notification/guest-web-push/acknowledgements') return route.fulfill({ status: 204 });
        apiReads.push(path);
        if (path.endsWith('/options') || path === '/api/authentication/me') {
          const snapshot = await page.evaluate(() => ({
            frames: globalThis.window.__hotelQrFrames,
            trackStates: globalThis.window.__hotelQrTracks.map((track) => track.readyState),
          }));
          if (snapshot.trackStates.length) {
            cameraSnapshots.push(snapshot);
            releasedAtApi.push(snapshot.trackStates.every((state) => state === 'ended'));
          }
        }
        if (path.includes('/public/accommodations/missing-hotel/'))
          return route.fulfill({ status: 404, json: { code: 'GUEST_NOT_FOUND', message: 'Hotel not found' } });
        if (path.endsWith('/checkin-groups/options'))
          return route.fulfill({
            json: {
              accommodationName: 'Khách sạn QR kiểm thử',
              today: new Date().toISOString().slice(0, 10),
              maxCheckInDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
              asksGroupPayment: true,
              roomTypes: [],
            },
          });
        if (path === '/api/authentication/me')
          return route.fulfill({
            json: {
              type: 'GUEST',
              id: 'synthetic-stay',
              accommodationId: 'camera-hotel',
              email: null,
              name: null,
              roleCodes: [],
              permissionCodes: [],
              accommodationName: 'Khách sạn QR kiểm thử',
              roomCode: '304',
            },
          });
        if (path === '/api/communication/accommodations/camera-hotel/channels')
          return route.fulfill({ json: { items: [], nextAfterId: null } });
        if (path === '/api/booking/guest/checkout-request') return route.fulfill({ status: 204 });
        if (path.endsWith('/guest/items') || path.endsWith('/guest/orders'))
          return route.fulfill({ json: { items: [], page: 0, size: 100, hasNext: false } });
        if (path.includes('/tasks')) return route.fulfill({ json: { items: [], page: 0, size: 20, hasNext: false } });
        return route.fulfill({
          status: 404,
          json: { code: 'FIXTURE_NOT_FOUND', message: 'Fixture endpoint unavailable' },
        });
      });
      let passed = false;
      try {
        await installGuestSessionFixture(page, {
          identity: {
            ...guestIdentity,
            id: 'synthetic-stay',
            accommodationId: 'camera-hotel',
            accommodationName: 'Khách sạn QR kiểm thử',
          },
          onEstablish: async () => {
            apiReads.push(guestSessionPath);
            const snapshot = await page.evaluate(() => ({
              frames: globalThis.window.__hotelQrFrames,
              trackStates: globalThis.window.__hotelQrTracks.map((track) => track.readyState),
            }));
            assert.ok(snapshot.trackStates.length > 0, 'QR establishment follows actual camera capture');
            cameraSnapshots.push(snapshot);
            releasedAtApi.push(snapshot.trackStates.every((state) => state === 'ended'));
          },
        });
        await page.goto(host.origin);
        assert.equal(
          await page.evaluate(() =>
            globalThis.navigator.mediaDevices.getUserMedia.toString().includes('[native code]'),
          ),
          true,
        );
        await page.getByRole('button', { name: 'Quét mã QR', exact: true }).click();
        await page.waitForFunction(() => globalThis.window.__hotelQrFrames.some((frame) => frame.readyState >= 2));
        await page.screenshot({ animations: 'disabled', path: resolve(directory, `${scenario.name}-camera.png`) });
        if (scenario.destination === 'hotel') {
          await page.getByRole('button', { name: 'Bắt đầu', exact: true }).waitFor();
          const url = new URL(page.url());
          assert.equal(url.searchParams.get('accommodation'), 'camera-hotel');
          assert.ok(url.pathname.endsWith('/checkin'));
          await page.getByText('Khách sạn QR kiểm thử', { exact: true }).waitFor();
          assert.ok(
            apiReads.some((path) => path.includes('/public/accommodations/camera-hotel/') && path.endsWith('/options')),
          );
          assert.equal(
            apiReads.some((path) => path === guestSessionPath),
            false,
            'hotel QR does not authenticate as a stay',
          );
        } else if (scenario.destination === 'stay') {
          await page.getByRole('button', { name: 'Thoát', exact: true }).waitFor();
          assert.ok(apiReads.some((path) => path === guestSessionPath));
          assert.equal(
            apiReads.some((path) => path.endsWith('/options')),
            false,
            'stay QR keeps the existing authentication route',
          );
        } else {
          await page.getByText(scenario.error, { exact: true }).waitFor();
          const retry = page.getByRole('button', { name: 'Quét mã QR', exact: true });
          await retry.waitFor();
          assert.equal(await retry.isEnabled(), true, 'the guest can retry after a rejected QR');
          assert.equal(await page.getByText('Đang kiểm tra mã QR…', { exact: true }).count(), 0);
          assert.equal(await page.getByText('Đang tìm mã QR…', { exact: true }).count(), 0);
          assert.equal(await page.locator('video').count(), 0, 'rejected QR exits capture instead of spinning');
          assert.equal(
            await page.evaluate(() => globalThis.window.__hotelQrTracks.every((track) => track.readyState === 'ended')),
            true,
          );
          if (scenario.name === 'unsupported-qr')
            assert.deepEqual(apiReads, [], 'untrusted QR cannot trigger a public or authentication request');
          else assert.ok(apiReads.some((path) => path.includes('/missing-hotel/')));
        }
        assert.ok(workers.length > 0, 'real QR Worker decoded native video');
        assert.ok(releasedAtApi.every(Boolean), 'capture releases before route validation/authentication');
        assert.deepEqual(
          mutations,
          scenario.destination === 'stay' ? ['POST'] : [],
          'only a recognized stay QR establishes a device session',
        );
        assert.deepEqual(errors, []);
        await page.screenshot({ animations: 'disabled', path: resolve(directory, `${scenario.name}-result.png`) });
        let camera = await page.evaluate(() => ({
          frames: globalThis.window.__hotelQrFrames,
          trackStates: globalThis.window.__hotelQrTracks.map((track) => track.readyState),
        }));
        if (!camera.frames.length && cameraSnapshots.length) camera = cameraSnapshots[0];
        await writeFile(
          resolve(directory, `${scenario.name}-proof.json`),
          JSON.stringify(
            {
              result: 'passed',
              scenario: scenario.name,
              nativeGetUserMedia: true,
              realDecoder: true,
              physicalDevice: false,
              buildId: (await readFile(resolve('app/pwa/.next/BUILD_ID'), 'utf8')).trim(),
              workers: workers.length,
              camera,
              releasedAtApi,
              apiReads,
              mutations: mutations.length,
              errorRecovery: !!scenario.error,
              mechanism: 'Local synthetic Y4M native capture → shipped QR Worker → real entry routing and validation',
            },
            null,
            2,
          ),
        );
        passed = true;
      } finally {
        if (!passed)
          await page
            .screenshot({ animations: 'disabled', path: resolve(directory, `${scenario.name}-failure.png`) })
            .catch(() => undefined);
        await context.close();
        if (recordTour) {
          await page.video().saveAs(resolve(directory, `${scenario.name}.webm`));
          await rm(await page.video().path(), { force: true });
        }
        await browser.close();
      }
    },
    60000,
  );
