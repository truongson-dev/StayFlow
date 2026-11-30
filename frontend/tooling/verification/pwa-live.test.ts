import type { Server } from 'node:http';
import { startPwaGateway, pwaGatewayAddress } from './pwa-host';
import { browserOptions } from './browser-fixture';
import { acceptPwaTerms, assertPwaFitsViewport } from './pwa-browser-controls.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { startNextHost } from './server-host.mjs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { generateReservationQrMutationOptions } from '../../packages/features/generate-reservation-qr/index';
import { claimTaskMutationOptions } from '../../packages/features/claim-task/index';
import { createTaskApi } from '../../packages/entities/task/index';
import { createConversationApi } from '../../packages/entities/conversation/index';
import { createSendMessageActions } from '../../packages/features/send-message/index';
import { createBrowserMultipartPort } from '../../app/extension/src/shared/platform/files/index';
import { unwrapApiResult } from '../../packages/shared/api/index';
import { accommodationId, inHouseStay, mutate, required, runtime } from './live-fixtures';

async function run(args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn('pnpm', args, { cwd: resolve('app/pwa'), env, stdio: 'ignore' });
  const status = await new Promise<number | null>((done) => child.once('exit', done));
  if (status !== 0) throw new Error('Guest production build failed; run its build directly for diagnostics');
}
async function privateStateIsEmpty(page: Page) {
  // Boolean diagnostics never contain credentials.
  expect(await page.evaluate(() => !location.hash.includes('access_token'))).toBe(true);
  expect(
    await page.evaluate(() =>
      [...Object.values(localStorage), ...Object.values(sessionStorage)].every((value) => !value.includes('eyJ')),
    ),
  ).toBe(true);
}
/** Errors surface as @di/ui toasts (role status inside the toast layer), not inline alerts. */
function openToast(page: Page) {
  return page.locator('[data-toast-layer] [data-state="open"]');
}

async function openQr(page: Page, origin: string, guestUrl: string) {
  // Playwright navigation errors include full URLs; do not let a QR fragment reach test diagnostics.
  try {
    await page.goto(`${origin}/${new URL(guestUrl).hash}`);
  } catch {
    throw new Error('Guest QR navigation failed');
  }
}
function fixtureSql(sql: string) {
  const database = required('FE_HEADLESS_DB_CONTAINER');
  if (!/^stayflow-fe-db-[a-f0-9]{12}$/.test(database)) throw new Error('Not a disposable database');
  const result = spawnSync(
    'docker',
    ['exec', '-i', database, 'psql', '-U', 'headless', '-d', 'headless', '-v', 'ON_ERROR_STOP=1'],
    { input: sql, stdio: ['pipe', 'ignore', 'ignore'] },
  );
  if (result.status !== 0) throw new Error('Disposable guest fixture setup failed');
}
function largeValidPng(png: Buffer) {
  // A valid ancillary PNG text chunk keeps the real image intact while crossing Next's default 10 MiB proxy limit.
  const data = Buffer.concat([Buffer.from('fixture\0'), Buffer.alloc(11 * 1024 * 1024, 97)]);
  const typed = Buffer.concat([Buffer.from('tEXt'), data]);
  let crc = 0xffffffff;
  for (const byte of typed) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([png.subarray(0, -12), header, typed, checksum, png.subarray(-12)]);
}

// Runner provisions and removes all backend data; never set this URL to retained infrastructure.
describe
  .skipIf(!process.env.FE_HEADLESS_LIVE_URL)
  .sequential('guest PWA: production mobile browser and disposable Kotlin backend', () => {
    it('adopts QR, creates/cancels services, tracks staff ownership, chats, isolates guests and verifies online PWA installability', async () => {
      const artifactDirectory = resolve(process.env.FE_BROWSER_REPORT_DIR ?? 'test-results/ci/pwa-live');
      await mkdir(artifactDirectory, { recursive: true });
      const manager = runtime();
      const staff = runtime();
      const owner = runtime();
      let host: Awaited<ReturnType<typeof startNextHost>> | undefined;
      let browser: Browser | undefined;
      let gateway: Server | undefined;
      let context: BrowserContext | undefined;
      let passed = false;
      const profile = await mkdtemp(resolve(tmpdir(), 'stayflow-pwa-browser-'));
      try {
        await manager.login('manager');
        await staff.login('housekeeper');
        await owner.login('owner');
        const stay = await inHouseStay(owner, 'BROWSER-101', 'Phạm Minh Châu');
        const qr = await mutate(
          manager.queryClient,
          generateReservationQrMutationOptions({ ...manager.dependencies(), reservationId: stay.reservationId }),
          undefined,
        );
        const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
        const env = {
          ...process.env,
          STAYFLOW_BUILD_ENV: 'provided',
          PWA_API_BASE_URL: required('FE_HEADLESS_LIVE_URL'),
        };
        if (process.env.FE_PWA_PREBUILT !== '1') await run(['build'], env);
        host = await startNextHost('pwa', { env, readyPath: `${basePath}/`, timeoutMs: 60_000 });
        let origin = host.origin;
        // Both fresh and prebuilt Next outputs use the origin trusted by the fixture's cookie policy.
        gateway = await startPwaGateway(host.port, required('FE_HEADLESS_LIVE_URL'));
        const address = pwaGatewayAddress(gateway);
        if (!address || typeof address === 'string') throw new Error('Missing gateway port');
        origin = `http://127.0.0.1:${address.port}`;
        origin += basePath;
        const routes = JSON.parse(
          await readFile(resolve('app/pwa/.next/server/app-paths-manifest.json'), 'utf8'),
        ) as Record<string, string>;
        expect(
          Object.keys(routes)
            .filter((route) => !route.startsWith('/_'))
            .sort(),
        ).toEqual(['/checkin/page', '/manifest.webmanifest/route', '/page']);
        context = await chromium.launchPersistentContext(profile, {
          ...browserOptions(),
          locale: 'vi-VN',
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
        });
        browser = context.browser() ?? undefined;
        if (!browser) throw new Error('Missing persistent browser');
        context.setDefaultTimeout(30_000);
        await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
        const page = await context.newPage();
        await page.addInitScript(() => {
          const state = window as Window & { __guestInstallPromptObserved?: boolean };
          state.__guestInstallPromptObserved = false;
          window.addEventListener('beforeinstallprompt', () => {
            state.__guestInstallPromptObserved = true;
          });
        });
        const pageErrors: string[] = [];
        page.on('pageerror', (error) => pageErrors.push(error.name));
        // Every browser-created request carries a distinct Analytics case the page opened before submitting.
        const createdCases: unknown[] = [];
        page.on('request', (request) => {
          if (
            request.method() === 'POST' &&
            /\/api\/task\/accommodations\/[^/]+\/tasks$/.test(new URL(request.url()).pathname)
          )
            createdCases.push(request.postDataJSON()?.caseId);
        });
        await page.goto(origin);
        await page.getByRole('button', { name: 'Quét mã QR', exact: true }).waitFor();
        const photo = await page.locator('img[src^="data:image/svg+xml"]').last().screenshot();
        await openQr(page, origin, qr.guestUrl);
        await acceptPwaTerms(page, { stay: true });
        await page.reload();
        await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).waitFor();
        expect(new URL(page.url()).hash).toBe('');
        expect(
          (await page.context().cookies()).some(
            (cookie) => cookie.name.startsWith('__Host-stayflow-guest-') && cookie.httpOnly && cookie.secure,
          ),
        ).toBe(true);
        await page.getByRole('button', { name: 'Gọi dịch vụ', exact: true }).click();
        // The header names the guest's own hotel and room, read from the verified guest identity.
        await page.getByText('Sông Hàn Boutique', { exact: true }).waitFor();
        await page.getByText('Phòng BROWSER-101', { exact: true }).waitFor();
        expect(
          await page
            .getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ })
            .evaluate((element) => element.tagName),
        ).toBe('TEXTAREA');
        const textareaStyle = await page
          .getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ })
          .evaluate((element) => {
            const style = getComputedStyle(element);
            return {
              tag: element.tagName,
              className: element.className,
              borderRadius: style.borderRadius,
              backgroundColor: style.backgroundColor,
              padding: style.padding,
              paddingLeft: style.paddingLeft,
              color: style.color,
            };
          });
        await writeFile(resolve(artifactDirectory, 'pwa-textarea-style.json'), JSON.stringify(textareaStyle, null, 2));
        expect(parseFloat(textareaStyle.borderRadius)).toBeGreaterThanOrEqual(8);
        expect(parseFloat(textareaStyle.paddingLeft)).toBeGreaterThanOrEqual(12);
        await privateStateIsEmpty(page);
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-services.png'), fullPage: true });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.getByRole('button', { name: 'Chế độ tối', exact: true }).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-services-dark.png'), fullPage: true });
        await page.getByRole('button', { name: 'Chế độ sáng', exact: true }).click();
        expect(await page.locator('html').getAttribute('lang')).toBe('vi');
        await page.getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ }).fill('Bản nháp được giữ khi đổi tab');
        await page.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
        await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
        expect(await page.getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ }).inputValue()).toBe(
          'Bản nháp được giữ khi đổi tab',
        );
        await page.setViewportSize({ width: 320, height: 740 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const assertHotelContext = async () => {
          const hotel = page.getByText('Sông Hàn Boutique', { exact: true });
          expect(await hotel.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
          const room = page.getByText('Phòng BROWSER-101', { exact: true });
          expect(await room.isVisible()).toBe(true);
          expect(await room.ariaSnapshot()).toContain('Phòng BROWSER-101');
          expect(
            await room.evaluate((element) => {
              const bounds = element.getBoundingClientRect();
              const style = getComputedStyle(element);
              return (
                bounds.left >= 0 &&
                bounds.right <= innerWidth &&
                !element.closest('[aria-hidden="true"]') &&
                (element.scrollWidth <= element.clientWidth ||
                  (style.textOverflow === 'ellipsis' && style.overflowX === 'hidden'))
              );
            }),
          ).toBe(true);
        };
        // Long room identifiers may intentionally ellipsize; the complete value remains accessible.
        await assertHotelContext();
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-services-320.png'), fullPage: true });
        await page.setViewportSize({ width: 390, height: 844 });
        console.info(
          'Guest browser: QR adoption, public routes, simple tab navigation and Vietnamese mobile light/dark layout passed.',
        );
        const createRequest = async (content: string) => {
          await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
          await page.getByRole('button', { name: 'Gọi dịch vụ', exact: true }).click();
          await page.getByRole('combobox', { name: 'Thể loại dịch vụ', exact: true }).click();
          await page.getByRole('option', { name: 'Dọn phòng', exact: true }).click();
          await page.getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ }).fill(content);
          await page.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).click();
          // Wait for the success-opened detail screen before reading BE.
          await page.getByRole('button', { name: 'Đóng', exact: true }).waitFor();
          const tasks = unwrapApiResult(await createTaskApi(staff.client).list(accommodationId));
          const task = tasks.items.find((item) => item.content === content);
          if (!task) throw new Error('Browser-created request missing from actual backend');
          await page.getByRole('button', { name: 'Đóng', exact: true }).click();
          return task;
        };
        // Create with real image/video, then lose the upload response after BE accepted it.
        // Retrying must reuse both the task and the client message ID.
        const video = Buffer.from(
          await page.evaluate(async () => {
            const canvas = document.createElement('canvas');
            canvas.width = 160;
            canvas.height = 120;
            const drawing = canvas.getContext('2d')!;
            drawing.fillStyle = '#526b5b';
            drawing.fillRect(0, 0, 160, 120);
            drawing.fillStyle = '#ffffff';
            drawing.font = '18px sans-serif';
            drawing.fillText('Room request', 16, 65);
            const stream = canvas.captureStream(10);
            const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
            const chunks: Blob[] = [];
            recorder.ondataavailable = (event) => chunks.push(event.data);
            const finished = new Promise<Blob>((resolve) => {
              recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
            });
            recorder.start();
            let frame = 0;
            const drawingFrames = setInterval(() => {
              drawing.fillStyle = frame++ % 2 ? '#ffffff' : '#526b5b';
              drawing.fillRect(140, 100, 10, 10);
            }, 50);
            await new Promise((resolve) => setTimeout(resolve, 1200));
            clearInterval(drawingFrames);
            recorder.stop();
            const blob = await finished;
            stream.getTracks().forEach((track) => track.stop());
            return Array.from(new Uint8Array(await blob.arrayBuffer()));
          }),
        );
        await page.getByRole('combobox', { name: 'Thể loại dịch vụ', exact: true }).click();
        await page.getByRole('option', { name: 'Dọn phòng', exact: true }).click();
        await page
          .getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ })
          .fill('Vui lòng kiểm tra phòng theo ảnh và video.');
        const picker = page.getByLabel('Ảnh hoặc video', { exact: true });
        await picker.setInputFiles({
          name: 'unsupported.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('pdf'),
        });
        await page
          .getByRole('alert')
          .filter({ hasText: /^Chọn tối đa 10 ảnh\/video/ })
          .waitFor();
        expect(await openToast(page).count()).toBe(0);
        expect(await page.getByRole('button', { name: 'Bỏ tệp unsupported.pdf', exact: true }).count()).toBe(0);
        await picker.setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: photo });
        await page.getByRole('button', { name: 'Bỏ tệp room.png', exact: true }).click();
        await picker.setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: photo });
        await picker.setInputFiles({ name: 'room.webm', mimeType: 'video/webm', buffer: video });
        await page.getByRole('button', { name: 'Ảnh và video đã chọn', exact: true }).click();
        const gallery = page.getByRole('dialog', { name: 'Ảnh và video đã chọn', exact: true });
        await gallery.getByRole('button', { name: 'Tệp sau', exact: true }).click();
        await gallery.getByRole('button', { name: 'Bỏ tệp room.webm', exact: true }).waitFor();
        await gallery.getByRole('button', { name: 'Đóng', exact: true }).click();
        await assertPwaFitsViewport(page);
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-request-media.png'), fullPage: true });
        await page.getByRole('button', { name: 'Chế độ tối', exact: true }).click();
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-request-media-dark.png'), fullPage: true });
        await page.getByRole('button', { name: 'Chế độ sáng', exact: true }).click();
        await page.setViewportSize({ width: 320, height: 740 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await assertHotelContext();
        await page.setViewportSize({ width: 390, height: 844 });
        let lostUploadResponse = false;
        await page.route('**/channels/*/messages', async (route) => {
          const transportHeaders = await route.request().allHeaders();
          expect(Boolean(transportHeaders.authorization)).toBe(false);
          expect(transportHeaders['x-stayflow-guest']).toBe('1');
          expect(Boolean(transportHeaders['x-stayflow-guest-stay'])).toBe(true);
          expect(transportHeaders.cookie?.includes('__Host-stayflow-guest-')).toBe(true);
          if (route.request().method() === 'POST' && !lostUploadResponse) {
            lostUploadResponse = true;
            const response = await route.fetch();
            expect(response.ok()).toBe(true);
            await route.abort('failed');
          } else await route.continue();
        });
        await page.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).click();
        await page
          .getByText('Yêu cầu đã được tạo, nhưng ảnh/video chưa gửi xong. Thử gửi lại hoặc mở yêu cầu.', {
            exact: true,
          })
          .waitFor();
        expect(await page.getByRole('textbox', { name: /^Nội dung yêu cầu(?:\s*\*)?$/ }).isDisabled()).toBe(true);
        expect(await page.getByRole('combobox', { name: 'Thể loại dịch vụ', exact: true }).isDisabled()).toBe(true);
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-request-media-retry.png'), fullPage: true });
        await page.getByRole('button', { name: 'Gửi lại ảnh/video', exact: true }).click();
        await page.getByRole('button', { name: 'Đóng', exact: true }).waitFor();
        await page.unrouteAll({ behavior: 'wait' });
        const mediaTasks = unwrapApiResult(await createTaskApi(staff.client).list(accommodationId)).items.filter(
          (task) => task.content === 'Vui lòng kiểm tra phòng theo ảnh và video.',
        );
        expect(mediaTasks).toHaveLength(1);
        await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
        const uploadLog = page.getByRole('log', { name: 'Tin nhắn', exact: true });
        const uploadedPhoto = uploadLog.locator('img[alt="room.png"]');
        // Media renders inline; a lost response/retry must not duplicate either attachment.
        await expect
          .poll(() => uploadedPhoto.evaluate((element) => (element as HTMLImageElement).naturalWidth))
          .toBeGreaterThan(0);
        expect(await uploadedPhoto.count()).toBe(1);
        expect(await uploadLog.getByRole('button', { name: 'Xem video', exact: true }).count()).toBe(1);
        expect(await page.getByRole('dialog', { name: 'Nội dung tin nhắn', exact: true }).count()).toBe(0);
        await uploadLog.getByRole('button', { name: 'Xem ảnh', exact: true }).click();
        const photoViewer = page.getByRole('dialog', { name: 'room.png', exact: true });
        await expect
          .poll(() => photoViewer.locator('img').evaluate((element) => (element as HTMLImageElement).naturalWidth))
          .toBeGreaterThan(0);
        await photoViewer.getByRole('button', { name: 'Đóng xem trước', exact: true }).click();
        await uploadLog.getByRole('button', { name: 'Xem video', exact: true }).click();
        const videoViewer = page.getByRole('dialog', { name: 'room.webm', exact: true });
        const uploadedVideo = videoViewer.locator('video');
        await expect
          .poll(() => uploadedVideo.evaluate((element) => (element as HTMLVideoElement).readyState))
          .toBeGreaterThanOrEqual(2);
        expect(await uploadedVideo.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(true);
        expect(await videoViewer.isVisible()).toBe(true);
        expect(await page.getByRole('dialog', { includeHidden: true }).count()).toBe(1);
        await uploadedVideo.evaluate(async (element) => {
          const video = element as HTMLVideoElement;
          video.currentTime = 0;
          await video.play();
        });
        expect(await uploadedVideo.evaluate((element) => (element as HTMLVideoElement).error)).toBeNull();
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-request-media-sent.png'), fullPage: true });
        await videoViewer.getByRole('button', { name: 'Đóng xem trước', exact: true }).click();
        expect(await page.getByRole('dialog').count()).toBe(0);
        await page.getByRole('button', { name: 'Đóng', exact: true }).click();
        console.info(
          'Guest request: image/video selection, validation, real upload/playback and retry without duplicate task/message passed.',
        );
        const cancelled = await createRequest('Browser request to cancel\nPlease bring fresh towels.');
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-request-list.png'), fullPage: true });
        await page.getByTestId(`request-${cancelled.id}`).click();
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-detail-progress.png'), fullPage: true });
        await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
        await page.getByRole('button', { name: 'Xác nhận hủy', exact: true }).click();
        await expect
          .poll(
            async () => unwrapApiResult(await createTaskApi(staff.client).detail(accommodationId, cancelled.id)).status,
          )
          .toBe('cancelled_by_guest');
        await page.getByRole('button', { name: 'Đóng', exact: true }).click();
        const claimed = await createRequest('Browser request staff will claim');
        await page.getByTestId(`request-${claimed.id}`).click();
        await mutate(staff.queryClient, claimTaskMutationOptions(staff.dependencies()), claimed.id);
        const progress = page.getByRole('list', { name: 'Tiến độ xử lý', exact: true });
        expect(await progress.getByRole('listitem').count()).toBe(4);
        await progress
          .locator('[aria-current="step"]')
          .getByText('Đang xử lý', { exact: true })
          .waitFor({ timeout: 30_000 });
        expect(await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).count()).toBe(0);
        await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
        expect(
          await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).evaluate((element) => element.tagName),
        ).toBe('TEXTAREA');
        expect(
          await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).evaluate((element) => {
            const style = getComputedStyle(element);
            return parseFloat(style.borderRadius) >= 8 && parseFloat(style.paddingLeft) >= 12;
          }),
        ).toBe(true);
        await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).fill('Guest browser live chat\nThank you.');
        await page.getByRole('button', { name: 'Chi tiết', exact: true }).click();
        await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
        expect(await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).inputValue()).toBe(
          'Guest browser live chat\nThank you.',
        );
        await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).fill('Guest browser live chat\nThank you.');
        await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
        await page.getByText('Guest browser live chat Thank you.', { exact: true }).waitFor();
        const channelPage = await createConversationApi(staff.client).list(accommodationId, { taskId: claimed.id });
        const claimedChannel = channelPage.items.find((item) => item.taskId === claimed.id);
        if (!claimedChannel) throw new Error('Claimed request channel was not returned by the backend');
        await page.getByRole('tab', { name: 'Cửa hàng', exact: true }).click();
        const reply = `Reception reply while shopping ${Date.now()}`;
        let replyMessageId: string | null = null;
        const visibleAcknowledgement = page.waitForResponse(
          (response) =>
            response.url().endsWith('/api/notification/guest-web-push/acknowledgements') &&
            response.request().method() === 'POST' &&
            Boolean(replyMessageId && response.request().postDataJSON().messageIds.includes(replyMessageId)),
        );
        const staffReply = await createSendMessageActions(
          staff.client,
          accommodationId,
          claimedChannel.id,
          createBrowserMultipartPort(),
        ).text({ clientMessageId: `pwa-notice-${Date.now()}`, body: reply });
        replyMessageId = staffReply.id;
        await page.getByText('Bạn có tin nhắn mới từ nhân viên.', { exact: true }).waitFor({ timeout: 20000 });
        expect((await visibleAcknowledgement).status()).toBe(204);
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-shop-incoming-message.png') });
        await page.getByRole('button', { name: 'Xem trao đổi', exact: true }).click();
        await page.getByText(reply, { exact: true }).waitFor();
        const chatDetail = page
          .getByLabel('Chi tiết yêu cầu', { exact: true })
          .filter({ has: page.getByRole('log', { name: 'Tin nhắn', exact: true }) });
        expect(await chatDetail.isVisible()).toBe(true);
        await page.getByText('Bạn có tin nhắn mới từ nhân viên.', { exact: true }).waitFor({ state: 'hidden' });
        const image = largeValidPng(photo);
        await expect
          .poll(() => chatDetail.getByRole('button', { name: 'Thêm ảnh hoặc video', exact: true }).isEnabled())
          .toBe(true);
        await chatDetail
          .getByLabel('Ảnh hoặc video', { exact: true })
          .setInputFiles({ name: 'guest-fixture.png', mimeType: 'image/png', buffer: image });
        expect(await page.getByRole('dialog', { name: /Tệp đã chọn/ }).count()).toBe(0);
        await chatDetail.getByRole('button', { name: 'guest-fixture.png', exact: true }).waitFor();
        expect(
          await chatDetail.getByRole('button', { name: 'Bỏ tệp guest-fixture.png', exact: true }).isEnabled(),
        ).toBe(true);
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-attachment-preview.png'), fullPage: true });
        await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
        const sentPhoto = chatDetail
          .getByRole('log', { name: 'Tin nhắn', exact: true })
          .locator('img[alt="guest-fixture.png"]');
        await expect
          .poll(() =>
            sentPhoto.evaluate(
              (image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0,
            ),
          )
          .toBe(true);
        await chatDetail
          .getByRole('log', { name: 'Tin nhắn', exact: true })
          .getByRole('button', { name: 'Xem ảnh', exact: true })
          .last()
          .click();
        const viewer = page.getByRole('dialog', { name: 'guest-fixture.png', exact: true });
        await expect
          .poll(() =>
            viewer
              .locator('img')
              .evaluate(
                (image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0,
              ),
          )
          .toBe(true);
        const downloadPromise = page.waitForEvent('download');
        await viewer.getByRole('link', { name: 'Tải xuống', exact: true }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('guest-fixture.png');
        expect(await download.failure()).toBe(null);
        const downloadPath = await download.path();
        if (!downloadPath) throw new Error('Missing authenticated image download');
        expect((await readFile(downloadPath)).equals(image)).toBe(true);
        await page.getByRole('button', { name: 'Đóng xem trước', exact: true }).click();
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-detail-chat.png'), fullPage: true });
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-detail-chat-viewport.png'), fullPage: false });
        expect(createdCases.length).toBeGreaterThanOrEqual(3);
        expect(createdCases.every((caseId) => typeof caseId === 'string' && caseId.length > 0)).toBe(true);
        expect(new Set(createdCases).size).toBe(createdCases.length);
        console.info(
          'Guest browser: create/cancel, staff claim, text and 11 MiB image upload/download/preview passed.',
        );
        await privateStateIsEmpty(page);
        const manifestLink = await page.locator('link[rel="manifest"]').getAttribute('href');
        expect(manifestLink).toBe(`${basePath}/manifest.webmanifest?lang=vi`);
        const manifestResponse = await page.request.get(`${new URL(origin).origin}${manifestLink}`);
        expect(manifestResponse.ok()).toBe(true);
        expect(manifestResponse.headers()['content-type']).toContain('manifest+json');
        expect(manifestResponse.headers()['content-language']).toBe('vi');
        const manifest = (await manifestResponse.json()) as {
          name: string;
          short_name: string;
          lang: string;
          scope: string;
          display: string;
          start_url: string;
          icons: { src: string; sizes: string; type: string; purpose?: string }[];
        };
        expect(manifest.name).toBe('StayFlow');
        expect(manifest.short_name).toBe('StayFlow');
        expect(manifest.lang).toBe('vi');
        expect(manifest.scope).toBe(basePath || '/');
        expect(manifest.display).toBe('standalone');
        expect(manifest.start_url).toBe(basePath || '/');
        expect(manifest.icons.some((icon) => icon.sizes === '192x192')).toBe(true);
        expect(manifest.icons.some((icon) => icon.sizes === '512x512')).toBe(true);
        expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
        const decodedIcons = [];
        for (const icon of manifest.icons) {
          const decoded = await page.evaluate(
            async (icon) => {
              const response = await fetch(icon.src);
              if (!response.ok) throw new Error('Manifest icon fetch failed');
              const image = await createImageBitmap(await response.blob());
              const result = {
                src: icon.src,
                width: image.width,
                height: image.height,
                type: response.headers.get('content-type'),
              };
              image.close();
              return result;
            },
            { ...icon, src: new URL(icon.src, `${new URL(origin).origin}${manifestLink}`).href },
          );
          expect(`${decoded.width}x${decoded.height}`).toBe(icon.sizes);
          expect(decoded.type).toContain(icon.type);
          decodedIcons.push(decoded);
        }
        expect(await page.evaluate(() => isSecureContext)).toBe(true);
        expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
        expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(0);
        const cdp = await context.newCDPSession(page);
        await cdp.send('Page.enable');
        const installability = await cdp.send('Page.getInstallabilityErrors');
        expect(installability.installabilityErrors).toEqual([]);
        const promptObserved = await page.evaluate(() =>
          Boolean((window as Window & { __guestInstallPromptObserved?: boolean }).__guestInstallPromptObserved),
        );
        await writeFile(
          resolve(artifactDirectory, 'pwa-installability.json'),
          JSON.stringify(
            {
              manifest,
              decodedIcons,
              installabilityErrors: installability.installabilityErrors,
              beforeinstallpromptObserved: promptObserved,
              installedOnDevice: false,
            },
            null,
            2,
          ),
        );
        console.info(
          `Guest PWA: manifest and decoded icons, Chromium installability errors=0; beforeinstallprompt=${promptObserved}. Device installation not exercised.`,
        );
        await cdp.detach();
        // A second stay of the same property exercises the reservation guard between guests.
        const otherQr = (await inHouseStay(owner, 'BROWSER-102', 'Đỗ Thanh Hà')).guestCredential;
        const otherContext = await browser.newContext({
          locale: 'vi-VN',
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
        });
        otherContext.setDefaultTimeout(30_000);
        const otherPage = await otherContext.newPage();
        await openQr(otherPage, origin, otherQr.guestUrl);
        await acceptPwaTerms(otherPage, { stay: true });
        await otherPage
          .getByRole('tab', { name: 'Dịch vụ', exact: true })
          .click()
          .catch(async (error: unknown) => {
            await otherPage.screenshot({
              path: resolve(artifactDirectory, 'pwa-other-guest-failure.png'),
              fullPage: true,
            });
            throw error;
          });
        await otherPage.getByText('Bạn chưa gửi yêu cầu nào.', { exact: true }).waitFor();
        expect(await otherPage.getByText(claimed.content, { exact: true }).count()).toBe(0);
        const denied = await otherPage.request
          .get(`${new URL(origin).origin}/api/task/accommodations/${accommodationId}/tasks/${claimed.id}`, {
            headers: { Authorization: `Bearer ${otherQr.accessToken}` },
          })
          .catch(() => {
            throw new Error('Guest isolation HTTP request failed');
          });
        expect([403, 404]).toContain(denied.status());
        await otherContext.close();
        console.info('Guest browser: same-property reservation isolation passed.');
        await page.getByRole('button', { name: 'Đóng', exact: true }).click();
        // Leaving asks first: "Ở lại" keeps the room session, the dialog's "Thoát" ends it.
        await page.getByRole('button', { name: 'Thoát', exact: true }).click();
        const leave = page.getByRole('dialog', { name: 'Thoát khỏi phòng?' });
        await leave.getByRole('button', { name: 'Ở lại', exact: true }).click();
        await leave.waitFor({ state: 'hidden' });
        expect(await page.getByRole('button', { name: 'Quét mã QR', exact: true }).count()).toBe(0);
        await page.getByRole('button', { name: 'Thoát', exact: true }).click();
        await leave.getByRole('button', { name: 'Thoát', exact: true }).click();
        await page.getByRole('button', { name: 'Quét mã QR', exact: true }).waitFor();
        // The install action belongs to the public entry screen; leaving keeps this document's prompt available.
        if (promptObserved) {
          const install = page.getByRole('button', { name: 'Cài ứng dụng', exact: true });
          expect(await install.count()).toBe(1);
          expect(await install.isEnabled()).toBe(true);
        }
        await privateStateIsEmpty(page);
        await page.screenshot({ path: resolve(artifactDirectory, 'pwa-entry.png'), fullPage: true });
        await openQr(page, origin, qr.guestUrl);
        await page.getByRole('button', { name: 'Gọi dịch vụ', exact: true }).waitFor();
        // Finish navigation while the stay is active; expiry polling may remove the tabs immediately afterward.
        await page.getByRole('tab', { name: 'Dịch vụ', exact: true }).click();
        if (!/^[0-9a-f-]{36}$/.test(stay.reservationId)) throw new Error('Unexpected stay identifier');
        // A guest still in house past the planned check-out keeps access until checkout (REQ-05), so only an
        // expired window would read as an overstay. End the stay the way the checkout finalize ends it: the window
        // closes and the stay is marked finalized.
        fixtureSql(
          `UPDATE reservations SET expires_at=CURRENT_TIMESTAMP - INTERVAL '1 second', ` +
            `checkout_finalized_at=CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE id='${stay.reservationId}';`,
        );
        // The request list reads the stay's tasks and orders on open and every 15 s, so the expired stay is
        // refused without a manual refresh, and the guest is told the stay ended rather than shown an invalid QR
        // (R6-web-22).
        const stayEnded = page.getByRole('heading', { name: 'Kỳ lưu trú đã kết thúc', exact: true });
        await stayEnded.waitFor({ timeout: 30_000 });
        await privateStateIsEmpty(page);
        // Scanning the ended stay's QR again lands on the same screen; "Quét mã QR khác" returns to the entry.
        await page.getByRole('button', { name: 'Quét mã QR khác', exact: true }).click();
        await page.getByRole('button', { name: 'Quét mã QR', exact: true }).waitFor();
        await openQr(page, origin, qr.guestUrl);
        await stayEnded.waitFor();
        await privateStateIsEmpty(page);
        console.info('Guest browser: local leave, same-document QR re-entry and expired-stay rejection passed.');
        expect(pageErrors).toEqual([]);
        passed = true;
      } finally {
        await context?.tracing.stop(passed ? {} : { path: resolve(artifactDirectory, 'trace.zip') });
        await browser?.close();
        await rm(profile, { recursive: true, force: true });
        await host?.stop();
        gateway?.closeAllConnections();
        if (gateway) await new Promise<void>((done) => gateway!.close(() => done()));
        await staff.dispose();
        await manager.dispose();
        await owner.dispose();
      }
    }, 600_000);
  });
