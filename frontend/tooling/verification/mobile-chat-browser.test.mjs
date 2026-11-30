import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';

const requireUi = createRequire(resolve('packages/ui/package.json'));
let server;
let browser;
let origin;
const stamp = '2026-10-30T08:00:00Z';
const channel = {
  id: 'channel',
  accommodationId: 'hotel',
  taskId: null,
  name: 'Buồng phòng',
  description: null,
  sortOrder: 0,
  active: true,
  voiceOpen: false,
  createdAt: stamp,
  updatedAt: stamp,
};
const image =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="0 0 112 112"><rect width="112" height="112" fill="#edf6f8"/><path fill="#b6d6df" d="M12 15h88v60H12z"/><path fill="white" d="M17 55h78v30H17z"/><path fill="#5674a5" d="M17 85h78v8H17z"/><path fill="#d6ebf0" d="M22 44h28v20H22zm40 0h28v20H62z"/></svg>',
  );
const file = (name, mediaType = 'image/jpeg', size = 1024) => ({ kind: 'uri', uri: image, name, mediaType, size });
const control = (page, label) => page.locator(`[aria-label="${label}"], [accessibilitylabel="${label}"]`).first();
async function screenshot(page, name) {
  if (!process.env.FE_MOBILE_CHAT_SCREENSHOTS) return;
  await mkdir(process.env.FE_MOBILE_CHAT_SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: resolve(process.env.FE_MOBILE_CHAT_SCREENSHOTS, name + '.png'),
    fullPage: true,
    animations: 'disabled',
  });
}
beforeAll(async () => {
  const { createServer } = await import(pathToFileURL(requireUi.resolve('vite')).href);
  server = await createServer({
    configFile: resolve('tooling/verification/mobile-chat-fixture/vite.config.mjs'),
    server: { port: 0 },
  });
  await server.listen();
  origin = server.resolvedUrls.local[0];
  browser = await chromium.launch(browserOptions());
  // Compile the actual screen once as fixture setup, outside the interaction test budget.
  const warmup = await browser.newPage();
  await warmup.goto(origin);
  await warmup.getByText('Buồng phòng', { exact: true }).waitFor();
  await warmup.close();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function open(locale = 'vi', hangRefresh = false) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const posts = [];
  let failed = false;
  const messages = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request();
      if (request.method() === 'POST') {
        const raw = request.postData();
        const payload = JSON.parse(raw.match(/\r\n\r\n(\{[^\r]+\})\r\n/)[1]);
        const names = [...raw.matchAll(/filename="([^"]+)"/g)].map((match) => match[1]);
        posts.push({ payload, names });
        if (failed) {
          failed = false;
          return route.fulfill({ status: 503, json: { message: 'Synthetic interrupted upload' } });
        }
        const message = {
          ...payload,
          id: 'sent',
          channelId: 'channel',
          senderStaffId: 'staff',
          senderReservationId: null,
          createdAt: stamp,
          updatedAt: stamp,
          attachments: names.map((name, i) => ({
            id: String(i),
            originalFilename: name,
            mediaType: 'image/jpeg',
            sizeBytes: 1024,
          })),
        };
        messages.splice(0, messages.length, message);
        return route.fulfill({ json: message });
      }
      if (hangRefresh && messages.length && request.url().includes('/messages')) return;
      if (request.url().includes('/attachments/')) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ json: request.url().includes('/messages') ? messages : channel });
    },
  );
  await page.goto(origin + '?locale=' + locale);
  await page.getByRole('textbox').waitFor();
  return {
    page,
    posts,
    errors,
    fail: () => {
      failed = true;
    },
  };
}
async function select(page, files, source = 'Thư viện') {
  await page.evaluate((files) => {
    globalThis.chatFixture.files = files;
  }, files);
  await control(page, 'Thêm ảnh hoặc video').click();
  await page.getByRole('button', { name: source, exact: true }).click();
}
it('selects multiple files, removes one, appends camera capture and sends one message', async () => {
  const { page, posts, errors } = await open();
  try {
    await select(page, [file('phong-302.jpg'), file('phong-303.jpg'), file('hanh-lang.mp4', 'video/mp4')]);
    await page.getByText('3/10 tệp · Tối đa 25 MiB mỗi tệp').waitFor();
    await screenshot(page, 'selected');
    await control(page, 'Bỏ tệp phong-303.jpg').click();
    await select(page, [file('camera.jpg')], 'Chụp ảnh');
    expect(await page.evaluate(() => globalThis.chatFixture.picks)).toEqual([
      { source: 'library', limit: 10 },
      { source: 'camera-photo', limit: 8 },
    ]);
    await page.getByRole('textbox').fill('Tình trạng phòng');
    await control(page, 'Gửi').click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0].names).toEqual(['phong-302.jpg', 'hanh-lang.mp4', 'camera.jpg']);
    expect(posts[0].payload.body).toBe('Tình trạng phòng');
    await expect.poll(() => control(page, 'Bỏ tệp camera.jpg').count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await page.close();
  }
});
it('shows per-file refusals, caps at ten, and enables selection after removal', async () => {
  const { page, posts } = await open();
  try {
    await select(page, [
      file('too-big.mp4', 'video/mp4', 25 * 1024 * 1024 + 1),
      file('document.pdf', 'application/pdf'),
      ...Array.from({ length: 11 }, (_, i) => file(`photo-${i}.jpg`)),
    ]);
    await page.getByText('Tệp phải có dữ liệu và không vượt quá 25 MiB.').waitFor();
    await page.getByText('Chỉ nhận ảnh JPG, PNG, WebP hoặc video MP4, WebM, MOV.').waitFor();
    expect(await control(page, 'Thêm ảnh hoặc video').isDisabled()).toBe(true);
    await screenshot(page, 'limit-and-validation');
    await control(page, 'Bỏ tệp photo-4.jpg').click();
    expect(await control(page, 'Thêm ảnh hoặc video').isDisabled()).toBe(false);
    await control(page, 'Gửi').click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0].names).toEqual([
      'photo-0.jpg',
      'photo-1.jpg',
      'photo-2.jpg',
      'photo-3.jpg',
      'photo-5.jpg',
      'photo-6.jpg',
      'photo-7.jpg',
      'photo-8.jpg',
      'photo-9.jpg',
    ]);
  } finally {
    await page.close();
  }
});
it('retains the complete draft and identity after failed upload, then retries the whole set', async () => {
  const { page, posts, fail } = await open();
  try {
    await select(page, [file('a.jpg'), file('b.jpg'), file('refused.pdf', 'application/pdf')]);
    await page.getByRole('textbox').fill('Giữ nguyên bản nháp');
    fail();
    await control(page, 'Gửi').click();
    await control(page, 'Thử gửi lại').waitFor();
    expect(await control(page, 'Thử gửi lại').isDisabled()).toBe(false);
    expect(await page.getByRole('textbox').inputValue()).toBe('Giữ nguyên bản nháp');
    expect(await page.evaluate(() => globalThis.chatFixture.released)).toEqual([]);
    await expect
      .poll(() =>
        page
          .getByText('Chưa thể hoàn tất thao tác. Vui lòng thử lại hoặc liên hệ quản trị viên.', { exact: true })
          .count(),
      )
      .toBe(1);
    // Only the refused file has an inline alert. Send failure belongs to the toast.
    expect(await page.locator('[role="alert"], [accessibilityrole="alert"]').count()).toBe(1);
    await screenshot(page, 'failed-send');
    await control(page, 'Bỏ tệp refused.pdf').click();
    await control(page, 'Thử gửi lại').click();
    await expect.poll(() => posts.length).toBe(2);
    expect(posts[1]).toEqual(posts[0]);
    await expect
      .poll(() => page.evaluate(() => globalThis.chatFixture.released))
      .toEqual(['refused.pdf', 'a.jpg', 'b.jpg']);
  } finally {
    await page.close();
  }
});
it('recovers from failure while preparing the second file without sending a partial message', async () => {
  const { page, posts } = await open();
  try {
    await select(page, [file('a.jpg'), file('b.jpg'), file('c.jpg')]);
    await page.evaluate(() => {
      globalThis.chatFixture.failPreparation = true;
    });
    await control(page, 'Gửi').click();
    await control(page, 'Thử gửi lại').waitFor();
    expect(posts).toHaveLength(0);
    await control(page, 'Thử gửi lại').click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0].names).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    expect(await page.evaluate(() => globalThis.chatFixture.preparations)).toEqual([
      ['a.jpg', 'b.jpg'],
      ['a.jpg', 'b.jpg', 'c.jpg'],
    ]);
  } finally {
    await page.close();
  }
});
it.each(['en', 'ko'])('renders selection copy in %s without overflow', async (locale) => {
  const { page } = await open(locale);
  try {
    await page.evaluate(
      (files) => {
        globalThis.chatFixture.files = files;
      },
      [file('phong-302.jpg')],
    );
    await control(page, locale === 'en' ? 'Add photo or video' : '사진 또는 동영상 추가').click();
    await page.getByRole('button', { name: locale === 'en' ? 'Library' : '보관함', exact: true }).click();
    await page
      .getByText(locale === 'en' ? '1/10 files · Up to 25 MiB each' : '1/10개 파일 · 파일당 최대 25 MiB')
      .waitFor();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(390);
    await screenshot(page, `selected-${locale}`);
  } finally {
    await page.close();
  }
});

it('clears the acknowledged draft and releases all previews even when history refresh hangs', async () => {
  const { page, posts } = await open('vi', true);
  try {
    await select(page, [file('removed.jpg'), file('sent.jpg'), file('invalid.pdf', 'application/pdf')]);
    await control(page, 'Bỏ tệp removed.jpg').click();
    await expect.poll(() => page.evaluate(() => globalThis.chatFixture.released)).toEqual(['removed.jpg']);
    await page.getByRole('textbox').fill('Đã gửi');
    await control(page, 'Gửi').click();
    await expect.poll(() => posts.length).toBe(1);
    await expect.poll(() => page.getByRole('textbox').inputValue()).toBe('');
    await expect.poll(() => control(page, 'Bỏ tệp sent.jpg').count()).toBe(0);
    expect(await control(page, 'Thử gửi lại').count()).toBe(0);
    await expect
      .poll(() => page.evaluate(() => globalThis.chatFixture.released))
      .toEqual(['removed.jpg', 'sent.jpg', 'invalid.pdf']);
    await screenshot(page, 'acknowledged-refresh-pending');
  } finally {
    await page.close();
  }
});
it('releases both valid and refused previews when the page unmounts after failure', async () => {
  const { page, fail } = await open();
  try {
    await select(page, [file('retry.jpg'), file('refused.pdf', 'application/pdf')]);
    fail();
    await control(page, 'Gửi').click();
    await control(page, 'Thử gửi lại').waitFor();
    expect(await page.evaluate(() => globalThis.chatFixture.released)).toEqual([]);
    await page.evaluate(() => globalThis.chatFixture.unmount());
    expect(await page.evaluate(() => globalThis.chatFixture.released)).toEqual(['retry.jpg', 'refused.pdf']);
  } finally {
    await page.close();
  }
});
it('releases picker results that arrive after the page unmounts', async () => {
  const { page } = await open();
  try {
    await page.evaluate(() => {
      globalThis.chatFixture.deferPicker = true;
    });
    await select(page, [file('late.jpg')]);
    await page.evaluate(() => {
      globalThis.chatFixture.unmount();
      globalThis.chatFixture.finishPicker();
    });
    await expect.poll(() => page.evaluate(() => globalThis.chatFixture.released)).toEqual(['late.jpg']);
  } finally {
    await page.close();
  }
});
