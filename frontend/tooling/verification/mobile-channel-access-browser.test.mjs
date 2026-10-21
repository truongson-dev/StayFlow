import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { browserOptions } from './browser-fixture';

const root = resolve(import.meta.dirname, '../..');
const mobileRequire = createRequire(resolve(root, 'app/mobile/package.json'));
const uiRequire = createRequire(resolve(root, 'packages/ui/package.json'));
const { createServer } = await import(uiRequire.resolve('vite'));
const nativeWeb = createRequire(mobileRequire.resolve('expo-system-ui/package.json')).resolve('react-native-web');
let server, browser, scratch, origin;
const now = '2026-10-30T03:00:00.000Z';
const checkout = {
  id: 'checkout',
  accommodationId: 'hotel',
  taskId: null,
  checkoutReservationId: 'stay',
  name: 'Trả phòng 101',
  description: null,
  sortOrder: 0,
  active: true,
  voiceOpen: false,
  createdAt: now,
  updatedAt: now,
};
const internal = { ...checkout, id: 'internal', checkoutReservationId: null, name: 'Lễ tân' };
const task = {
  id: 'task',
  accommodationId: 'hotel',
  roomId: null,
  reservationId: 'stay',
  category: 'supplies',
  content: 'Khách cần thêm khăn',
  status: 'claimed',
  createdByStaffId: null,
  origin: 'manual',
  canClaim: false,
  ownerStaffId: 'holder',
  createdAt: now,
  updatedAt: now,
};
const taskChannel = {
  ...checkout,
  id: 'task-chat',
  taskId: 'task',
  checkoutReservationId: null,
  name: 'Yêu cầu của khách',
};
const message = (channelId, body, id = 'guest-message') => ({
  id,
  channelId,
  body,
  senderStaffId: id === 'guest-message' ? null : 'manager',
  senderReservationId: id === 'guest-message' ? 'stay' : null,
  createdAt: now,
  updatedAt: now,
  clientMessageId: id,
  attachments: [],
});

beforeAll(async () => {
  scratch = await mkdtemp(resolve(tmpdir(), 'stayflow-mobile-channel-access-'));
  server = await createServer({
    configFile: false,
    root,
    cacheDir: resolve(scratch, 'vite'),
    resolve: {
      extensions: ['.web.mjs', '.mjs', '.web.js', '.js', '.web.ts', '.ts', '.web.tsx', '.tsx', '.json'],
      alias: [
        { find: /^react-native$/, replacement: nativeWeb },
        { find: /^react(\/.*)?$/, replacement: resolve(root, 'app/mobile/node_modules/react') + '$1' },
        { find: /^react-dom(.*)$/, replacement: resolve(root, 'app/mobile/node_modules/react-dom') + '$1' },
        { find: /^@repo\/entities(.*)$/, replacement: resolve(root, 'packages/entities') + '$1' },
        { find: /^@repo\/features(.*)$/, replacement: resolve(root, 'packages/features') + '$1' },
        { find: /^@repo\/shared(.*)$/, replacement: resolve(root, 'packages/shared') + '$1' },
        // These native viewers are never mounted by these text-only scenarios. Fail if a scenario starts using one.
        { find: '@di/ui/video-attachment.native', replacement: 'virtual:unused-native-viewers' },
        { find: '@di/ui/image-viewer.native', replacement: 'virtual:unused-native-viewers' },
        {
          find: '../../../widgets/voice-controls',
          replacement: resolve(root, 'tooling/verification/mobile/native-voice.tsx'),
        },
        { find: /^@di\/ui$/, replacement: resolve(root, 'packages/ui/src/index.ts') },
        {
          find: '@di/ui/option-dialog.native',
          replacement: resolve(root, 'tooling/verification/mobile/native-dialog.tsx'),
        },
      ],
      dedupe: ['react', 'react-dom', '@tanstack/react-query'],
    },
    optimizeDeps: { entries: ['tooling/verification/mobile-channel-access-fixture.tsx'] },
    esbuild: { jsx: 'automatic' },
    define: {
      'process.env.TAMAGUI_TARGET': '"web"',
      'process.env.NODE_ENV': '"test"',
      'process.env.TEST_NATIVE_PLATFORM': '""',
      'process.env.TAMAGUI_DYNAMIC_COLOR_IOS': '""',
      __DEV__: 'true',
    },
    plugins: [
      {
        name: 'mobile-channel-access-fixture',
        resolveId(id) {
          if (id === 'virtual:unused-native-viewers') return '\0' + id;
        },
        load(id) {
          if (id === '\0virtual:unused-native-viewers')
            return 'export function VideoAttachment() { throw new Error("Native video not covered"); } export const ImageViewer = VideoAttachment;';
        },
        configureServer(vite) {
          vite.middlewares.use('/fixture.html', async (_req, res) => {
            res.setHeader('Content-Type', 'text/html');
            res.end(
              await vite.transformIndexHtml(
                '/fixture.html',
                '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><div id="root"></div><script type="module" src="/tooling/verification/mobile-channel-access-fixture.tsx"></script></body></html>',
              ),
            );
          });
        },
      },
    ],
    // One-shot fixture server: no file watching, so the repository root does not exhaust inotify watchers.
    server: { host: '127.0.0.1', port: 0, fs: { allow: [root] }, watch: null },
  });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch(browserOptions());
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

async function open(role, taskMode = false) {
  const page = await browser.newPage({ viewport: { width: 390, height: 760 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const state = { denied: false, messages: [], sends: [], taskReads: 0 };
  await page.route(`${origin}/api/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let body;
    if (path === '/api/communication/accommodations/hotel/channels') {
      body = { items: role === 'receptionist' ? [internal] : [internal, checkout, taskChannel], nextAfterId: null };
    } else if (path.endsWith('/channels/checkout') || path.endsWith('/channels/task-chat')) {
      body = path.endsWith('/checkout') ? checkout : taskChannel;
    } else if (path.endsWith('/messages')) {
      const channelId = path.includes('/checkout/') ? 'checkout' : 'task-chat';
      if (request.method() === 'POST') {
        state.sends.push(request.postDataJSON());
        body = {
          ...message(channelId, request.postDataJSON().body, 'reply'),
          senderStaffId: role === 'owner' ? null : role,
          senderOwnerId: role === 'owner' ? role : null,
        };
        state.messages.push(body);
      } else body = [message(channelId, taskMode ? 'Xin mang thêm khăn.' : 'Tôi muốn trả phòng.'), ...state.messages];
    } else if (path.endsWith('/tasks/task')) {
      state.taskReads++;
      if (state.denied) return route.fulfill({ status: 403, json: { code: 'TASK_FORBIDDEN', message: 'Forbidden' } });
      body = task;
    } else if (path.endsWith('/tasks/task/offer')) {
      body = { ...task, ownerStaffId: 'replacement', ownerName: 'Lan' };
    } else if (path.endsWith('/attachments')) body = [];
    else if (path.endsWith('/activities')) body = { items: [], page: 0, size: 50, hasNext: false };
    else {
      errors.push(`Unexpected fixture request: ${request.method()} ${path}`);
      return route.fulfill({ status: 500, json: { message: 'Unexpected fixture request' } });
    }
    await route.fulfill({ json: body });
  });
  await page.goto(`${origin}/fixture.html?role=${role}${taskMode ? '&task=1' : ''}`);
  await page.locator('#root > *').first().waitFor();
  return { page, state, errors };
}
async function screenshot(page, name) {
  if (!process.env.FE_MOBILE_CHAT_SCREENSHOTS) return;
  await mkdir(process.env.FE_MOBILE_CHAT_SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: resolve(process.env.FE_MOBILE_CHAT_SCREENSHOTS, name + '.png'),
    animations: 'disabled',
  });
}
for (const role of ['manager', 'owner']) {
  it(`lets a non-holder ${role} discover, open and answer the checkout returned by the backend`, async () => {
    const { page, state, errors } = await open(role);
    try {
      await page.getByRole('button', { name: 'Trả phòng 101', exact: true }).waitFor();
      expect(await page.getByRole('button', { name: 'Yêu cầu của khách', exact: true }).count()).toBe(0);
      await screenshot(page, role + '-checkout-list');
      await page.getByRole('button', { name: 'Trả phòng 101', exact: true }).click();
      await page.getByText('Tôi muốn trả phòng.', { exact: true }).waitFor();
      const title = page.getByText('Trả phòng 101', { exact: true });
      const back = page.getByRole('button', { name: 'Quay lại', exact: true });
      expect(await title.count()).toBe(1);
      expect(await title.isVisible()).toBe(true);
      expect(await back.count()).toBe(1);
      expect(await back.isVisible()).toBe(true);
      expect(await page.getByRole('button', { name: /bộ đàm|thoại/i }).count()).toBe(0);
      await page.getByRole('textbox').fill('Tôi sẽ hỗ trợ trả phòng.');
      await page.locator('[accessibilitylabel="Gửi"]').click();
      await expect.poll(() => state.sends.length).toBe(1);
      await page.getByText('Tôi sẽ hỗ trợ trả phòng.', { exact: true }).waitFor();
      await screenshot(page, role + '-checkout-chat');
      await back.click();
      await page.getByRole('button', { name: 'Trả phòng 101', exact: true }).waitFor();
      expect(await page.getByRole('textbox').count()).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60_000);
}
it('does not offer checkout to a non-holder receptionist when the backend excludes it', async () => {
  const { page, errors } = await open('receptionist');
  try {
    await page.getByRole('button', { name: 'Lễ tân', exact: true }).waitFor();
    expect(await page.getByRole('button', { name: 'Trả phòng 101', exact: true }).count()).toBe(0);
    await screenshot(page, 'receptionist-list');
    expect(errors).toEqual([]);
  } finally {
    await page.close();
  }
}, 60_000);
it('unmounts the open task chat and removes its tab after reassignment returns 403 with cached detail', async () => {
  const { page, state, errors } = await open('holder', true);
  try {
    await page.getByRole('button', { name: 'Trao đổi', exact: true }).click();
    await page.getByText('Xin mang thêm khăn.', { exact: true }).waitFor();
    await screenshot(page, 'holder-task-chat-before');
    state.denied = true;
    await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
    await page.getByText('Công việc này đã được Lan nhận.', { exact: true }).waitFor();
    expect(state.taskReads).toBeGreaterThan(1);
    expect(await page.getByRole('button', { name: 'Trao đổi', exact: true }).count()).toBe(0);
    expect(await page.getByRole('textbox').count()).toBe(0);
    expect(await page.getByText('Xin mang thêm khăn.', { exact: true }).count()).toBe(0);
    await screenshot(page, 'holder-task-denied-after');
    expect(errors).toEqual([]);
  } finally {
    await page.close();
  }
}, 60_000);
