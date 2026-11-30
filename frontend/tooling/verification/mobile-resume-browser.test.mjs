import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import baseConfig from './mobile-chat-fixture/vite.config.mjs';
import { browserOptions } from './browser-fixture';

const root = resolve(import.meta.dirname, '../..');
let server, browser, scratch, origin;
const stamp = '2026-10-31T00:00:00Z';
beforeAll(async () => {
  const requireUi = createRequire(resolve(root, 'packages/ui/package.json'));
  const { createServer } = await import(requireUi.resolve('vite'));
  scratch = await mkdtemp(resolve(tmpdir(), 'stayflow-mobile-resume-'));
  server = await createServer({
    ...baseConfig,
    configFile: false,
    root,
    cacheDir: resolve(scratch, 'vite'),
    resolve: {
      ...baseConfig.resolve,
      alias: [
        {
          find: /^react-native$/,
          replacement: resolve(root, 'tooling/verification/mobile-resume-fixture/native-platform.ts'),
        },
        ...baseConfig.resolve.alias.filter((entry) => String(entry.find) !== '/^react-native$/'),
      ],
    },
    optimizeDeps: { entries: ['tooling/verification/mobile-resume-fixture.tsx'] },
    plugins: [
      {
        name: 'mobile-resume-fixture',
        enforce: 'pre',
        resolveId(source, importer) {
          if (
            importer?.endsWith('/app/bootstrap/use-notifications.ts') &&
            (source === '../../shared/platform' || source === 'expo/fetch')
          )
            return resolve(root, 'tooling/verification/mobile-resume-fixture/native-notifications.ts');
        },
        configureServer(vite) {
          vite.middlewares.use('/fixture.html', async (_req, res) => {
            res.setHeader('Content-Type', 'text/html');
            res.end(
              await vite.transformIndexHtml(
                '/fixture.html',
                '<!doctype html><html><meta charset="utf-8"><body><div id="root"></div><script type="module" src="/tooling/verification/mobile-resume-fixture.tsx"></script></body></html>',
              ),
            );
          });
        },
      },
    ],
    server: { ...baseConfig.server, port: 0 },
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

async function open(initiallyOffline = false, manager = false) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const state = {
    offline: initiallyOffline,
    identityStatus: 200,
    accessStatus: 200,
    identityReads: 0,
    accessReads: 0,
    channelAccess: true,
    identityId: 'staff',
    held: false,
    offDuty: manager,
    reads: 0,
    joins: 0,
    writes: 0,
    pushTokens: [],
    messages: [],
    pending: [],
    deadlineSeconds: 8 * 60 * 60,
    rejectVoice: false,
  };
  await page.route(`${origin}/api/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === '/api/authentication/me' || path === '/api/authorization/accommodations/hotel/me') {
      const isIdentity = path === '/api/authentication/me';
      if (isIdentity) state.identityReads++;
      else state.accessReads++;
      if (state.offline) return route.abort('internetdisconnected');
      if (state.held) await new Promise((resolve) => state.pending.push(resolve));
      const status = isIdentity ? state.identityStatus : state.accessStatus;
      const permissions = state.channelAccess ? ['communication.channel.read', 'communication.message.send'] : [];
      return route.fulfill({
        status,
        json:
          status !== 200
            ? { message: 'Authority denied' }
            : isIdentity
              ? {
                  type: 'STAFF',
                  id: state.identityId,
                  accommodationId: 'hotel',
                  email: null,
                  name: 'Staff',
                  roleCodes: manager ? ['manager'] : ['housekeeper'],
                  permissionCodes: permissions,
                  accommodationName: null,
                  roomCode: null,
                }
              : {
                  type: 'STAFF',
                  id: 'staff',
                  accommodationId: 'hotel',
                  revision: state.channelAccess ? 1 : 2,
                  roleCodes: manager ? ['manager'] : ['housekeeper'],
                  permissionCodes: permissions,
                  delegatablePermissionCodes: [],
                },
      });
    }
    if (path.endsWith('/work-shifts/current')) {
      state.reads++;
      if (state.offline) return route.abort('internetdisconnected');
      if (state.held) await new Promise((resolve) => state.pending.push(resolve));
      return route.fulfill({
        json: {
          serverTime: stamp,
          shift: state.offDuty
            ? null
            : {
                id: 'shift',
                staffId: 'staff',
                accommodationId: 'hotel',
                startedAt: stamp,
                expectedEndAt: new Date(Date.parse(stamp) + state.deadlineSeconds * 1000).toISOString(),
                endedAt: null,
              },
          durationOptions: state.offDuty ? [4, 8, 12] : [],
        },
      });
    }
    if (path.includes('/push/devices/')) {
      if (request.method() === 'PUT') {
        state.pushTokens.push(request.postDataJSON().token);
        return route.fulfill({ json: { id: 'device', deviceId: 'stable-id', active: true } });
      }
      return route.fulfill({ status: 204 });
    }
    const session = {
      id: `session-${state.joins}`,
      channelId: 'channel',
      staffId: 'staff',
      joinedAt: stamp,
      lastSeenAt: stamp,
      leftAt: null,
    };
    if (path.endsWith('/voice/sessions')) {
      if (state.rejectVoice) {
        state.offline = true;
        return route.fulfill({ status: 403, json: { code: 'WORK_SHIFT_REQUIRED', message: 'Shift ended' } });
      }
      state.joins++;
      return route.fulfill({
        json: {
          session: { ...session, id: `session-${state.joins}` },
          serverUrl: 'wss://voice.test',
          roomName: 'room',
          participantIdentity: 'staff',
          accessToken: 'fixture-media',
          tokenExpiresAt: '2030-01-01T00:00:00Z',
          leaseSeconds: 60,
          heartbeatIntervalSeconds: 20,
        },
      });
    }
    if (/\/(heartbeat|leave)$/.test(path)) return route.fulfill({ json: session });
    if (path.endsWith('/sign-out')) return route.fulfill({ status: 204 });
    if (path.endsWith('/messages')) {
      if (request.method() === 'POST') state.writes++;
      const messages = Array.from({ length: 20 }, (_, index) => ({
        id: `m-${index}`,
        channelId: 'channel',
        body: `Message ${index}`,
        clientMessageId: `m-${index}`,
        senderStaffId: 'colleague',
        senderReservationId: null,
        createdAt: stamp,
        updatedAt: stamp,
        attachments: [],
      }));
      return route.fulfill({ json: [...messages, ...state.messages] });
    }
    if (path.endsWith('/participants')) return route.fulfill({ json: { count: 1, participants: [] } });
    if (path.endsWith('/channels/channel'))
      return route.fulfill({
        json: {
          id: 'channel',
          accommodationId: 'hotel',
          taskId: null,
          name: 'Buồng phòng',
          description: null,
          sortOrder: 0,
          active: true,
          voiceOpen: true,
          createdAt: stamp,
          updatedAt: stamp,
        },
      });
    errors.push(`Unexpected request: ${request.method()} ${path}`);
    return route.fulfill({ status: 500, json: { message: 'Unexpected fixture request' } });
  });
  await page.goto(`${origin}/fixture.html`);
  await page.getByTestId('gate').waitFor();
  return {
    page,
    state,
    errors,
    release: () => {
      state.held = false;
      state.pending.splice(0).forEach((done) => done());
    },
  };
}
const text = (page, id) => page.getByTestId(id).textContent();
const send = (page) => page.locator('[accessibilitylabel="Gửi"]');

it('preserves history, scroll position, draft, live reads and voice during a held resume check', async () => {
  const f = await open();
  try {
    await expect.poll(() => text(f.page, 'voice')).toBe('connected');
    await f.page.getByRole('textbox').fill('Unsent draft');
    await f.page.getByRole('button', { name: 'Xem tin nhắn trước', exact: true }).click();
    await f.page.getByText('Message 19', { exact: true }).waitFor();
    const readPosition = (move = false) =>
      f.page.getByText('Message 0', { exact: true }).evaluate((element, move) => {
        let scroll = element.parentElement;
        while (scroll && !['auto', 'scroll'].includes(globalThis.getComputedStyle(scroll).overflowY))
          scroll = scroll.parentElement;
        if (!scroll) throw new Error('Message scroll container is missing');
        if (move) scroll.scrollTop = 50;
        return scroll.scrollTop;
      }, move);
    const offset = await readPosition(true);
    expect(offset).toBeGreaterThan(0);
    f.state.held = true;
    await f.page.getByRole('button', { name: 'Screen off', exact: true }).click();
    await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
    await expect.poll(() => text(f.page, 'gate')).toBe('rechecking');
    expect(await text(f.page, 'voice')).toBe('connected');
    expect(await f.page.getByRole('textbox').inputValue()).toBe('Unsent draft');
    expect(await f.page.getByRole('textbox').isEditable()).toBe(true);
    expect(await send(f.page).getAttribute('aria-disabled')).toBe('true');
    expect(await f.page.getByRole('button', { name: 'Tin mới nhất', exact: true }).isVisible()).toBe(true);
    expect(await readPosition()).toBe(offset);
    expect(await f.page.getByText('Đang kiểm tra ca làm việc…', { exact: true }).count()).toBe(0);
    f.state.messages.push({
      id: 'live',
      channelId: 'channel',
      body: 'Live while verifying',
      clientMessageId: 'live',
      senderStaffId: 'colleague',
      senderReservationId: null,
      createdAt: stamp,
      updatedAt: stamp,
      attachments: [],
    });
    await f.page.getByRole('button', { name: 'Live resync', exact: true }).click();
    await f.page.getByText('Live while verifying', { exact: true }).waitFor();
    expect(await readPosition()).toBe(offset);
    expect(f.state.joins).toBe(1);
    expect(f.state.writes).toBe(0);
    f.release();
    await expect.poll(() => text(f.page, 'gate')).toBe('verified');
    expect(await f.page.getByRole('textbox').inputValue()).toBe('Unsent draft');
    expect(f.state.joins).toBe(1);
    expect(f.errors).toEqual([]);
  } finally {
    f.release();
    await f.page.close();
  }
}, 60_000);

it('keeps an established workspace after network failure, then verifies and reconnects voice automatically', async () => {
  const f = await open();
  try {
    await expect.poll(() => text(f.page, 'voice')).toBe('connected');
    await f.page.getByRole('textbox').fill('Keep me');
    f.state.offline = true;
    await f.page.getByRole('button', { name: 'Screen off', exact: true }).click();
    await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
    await expect.poll(() => text(f.page, 'gate')).toBe('rechecking');
    await expect.poll(() => text(f.page, 'identity')).toBe('error');
    await expect.poll(() => text(f.page, 'access')).toBe('error');
    expect(f.state.identityReads).toBeGreaterThan(1);
    expect(f.state.accessReads).toBeGreaterThan(1);
    expect(await f.page.getByRole('textbox').inputValue()).toBe('Keep me');
    expect(await send(f.page).getAttribute('aria-disabled')).toBe('true');
    await expect.poll(() => f.state.reads).toBeGreaterThan(3);
    expect(await text(f.page, 'voice')).toBe('connected');
    await f.page.getByRole('button', { name: 'Lose transport', exact: true }).click();
    await expect.poll(() => text(f.page, 'voice')).toBe('reconnecting');
    expect(f.state.joins).toBe(1);
    f.state.offline = false;
    await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
    await expect.poll(() => text(f.page, 'gate'), { timeout: 15000 }).toBe('verified');
    await expect.poll(() => text(f.page, 'voice'), { timeout: 15000 }).toBe('connected');
    expect(f.state.joins).toBe(2);
    expect(await f.page.getByRole('textbox').inputValue()).toBe('Keep me');
    expect(await send(f.page).getAttribute('aria-disabled')).not.toBe('true');
    expect(f.errors).toEqual([]);
  } finally {
    await f.page.close();
  }
}, 60_000);

it.each(['off duty', 'sign out'])(
  'closes communication on confirmed %s',
  async (reason) => {
    const f = await open();
    try {
      await expect.poll(() => text(f.page, 'voice')).toBe('connected');
      if (reason === 'off duty') {
        f.state.offDuty = true;
        await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
        await expect.poll(() => text(f.page, 'gate')).toBe('locked');
        await expect.poll(() => text(f.page, 'voice')).toBe('idle');
        expect(await f.page.getByRole('textbox').count()).toBe(0);
      } else {
        await f.page.getByRole('button', { name: 'Sign out', exact: true }).click();
        await f.page.getByText('Signed out', { exact: true }).waitFor();
        expect(await f.page.getByRole('textbox').count()).toBe(0);
      }
      expect(f.errors).toEqual([]);
    } finally {
      await f.page.close();
    }
  },
  60_000,
);

it('never mounts operational reads for a workspace that has not been verified', async () => {
  const f = await open(true);
  try {
    await expect.poll(() => text(f.page, 'identity')).toBe('error');
    await expect.poll(() => text(f.page, 'access')).toBe('error');
    expect(await text(f.page, 'gate')).toBe('locked');
    expect(f.state.pushTokens).toEqual([]);
    expect(f.state.joins).toBe(0);
    expect(await f.page.getByRole('textbox').count()).toBe(0);
    expect(f.errors).toEqual([]);
  } finally {
    await f.page.close();
  }
}, 60_000);

it('stops audio at the cached shift deadline without losing the screen while offline', async () => {
  const f = await open();
  try {
    await expect.poll(() => text(f.page, 'voice')).toBe('connected');
    await f.page.getByRole('textbox').fill('Deadline draft');
    f.state.deadlineSeconds = 2;
    const reads = f.state.reads;
    await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
    await expect.poll(() => f.state.reads).toBeGreaterThan(reads);
    await expect.poll(() => text(f.page, 'gate')).toBe('verified');
    f.state.offline = true;
    await expect.poll(() => text(f.page, 'voice'), { timeout: 10000 }).toBe('reconnecting');
    expect(await f.page.getByRole('textbox').inputValue()).toBe('Deadline draft');
    expect(f.state.joins).toBe(1);
  } finally {
    await f.page.close();
  }
}, 60_000);

it('locks immediately on a voice-server shift rejection even if the reconciliation read fails', async () => {
  const f = await open();
  try {
    await expect.poll(() => text(f.page, 'voice')).toBe('connected');
    f.state.rejectVoice = true;
    await f.page.getByRole('button', { name: 'Lose transport', exact: true }).click();
    await expect.poll(() => text(f.page, 'gate')).toBe('locked');
    expect(await f.page.getByRole('textbox').count()).toBe(0);
    expect(f.state.joins).toBe(1);
    expect(f.errors).toEqual([]);
  } finally {
    await f.page.close();
  }
}, 60_000);

it.each(['identity-401', 'identity-403', 'access-403', 'access-404', 'identity-change', 'permission-loss'])(
  'honors an authoritative %s after the workspace was established',
  async (answer) => {
    const f = await open();
    try {
      await expect.poll(() => text(f.page, 'voice')).toBe('connected');
      if (answer === 'identity-change') f.state.identityId = 'other-staff';
      else if (answer === 'permission-loss') f.state.channelAccess = false;
      else {
        const [query, status] = answer.split('-');
        f.state[`${query}Status`] = Number(status);
      }
      await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
      await expect.poll(() => f.page.getByRole('textbox').count()).toBe(0);
      if (answer !== 'permission-loss') {
        await expect.poll(() => text(f.page, 'gate')).toBe('locked');
        await expect.poll(() => text(f.page, 'voice')).toBe('idle');
      }
      expect(f.errors).toEqual([]);
    } finally {
      await f.page.close();
    }
  },
  60_000,
);

it.each(['pending', 'failed'])(
  'holds native push token rotations during a %s recheck and registers the newest once on readmission',
  async (phase) => {
    const f = await open();
    try {
      await expect.poll(() => text(f.page, 'voice')).toBe('connected');
      await expect.poll(() => f.state.pushTokens).toEqual(['initial-native-fixture-token']);
      f.state.held = phase === 'pending';
      f.state.offline = phase === 'failed';
      await f.page.getByRole('button', { name: 'Screen off', exact: true }).click();
      await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
      await expect.poll(() => text(f.page, 'gate')).toBe('rechecking');
      if (phase === 'failed') {
        await expect.poll(() => text(f.page, 'identity')).toBe('error');
        await expect.poll(() => text(f.page, 'access')).toBe('error');
      }
      await f.page.getByRole('button', { name: 'Rotate push token', exact: true }).click();
      await f.page.getByRole('button', { name: 'Rotate push token', exact: true }).click();
      // A negative HTTP assertion spans the asynchronous native callback/registration queue.
      await f.page.waitForTimeout(100);
      expect(f.state.pushTokens).toEqual(['initial-native-fixture-token']);
      f.state.offline = false;
      f.release();
      if (phase === 'failed') await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
      await expect.poll(() => text(f.page, 'gate')).toBe('verified');
      await expect
        .poll(() => f.state.pushTokens)
        .toEqual(['initial-native-fixture-token', 'rotated-native-fixture-token-2']);
      expect(f.errors).toEqual([]);
    } finally {
      f.release();
      await f.page.close();
    }
  },
  60_000,
);

it('keeps an established shift-exempt manager workspace when identity and access background reads fail', async () => {
  const f = await open(false, true);
  try {
    await expect.poll(() => text(f.page, 'voice')).toBe('connected');
    await f.page.getByRole('textbox').fill('Manager draft');
    f.state.offline = true;
    await f.page.getByRole('button', { name: 'Screen off', exact: true }).click();
    await f.page.getByRole('button', { name: 'Screen on', exact: true }).click();
    await expect.poll(() => text(f.page, 'identity')).toBe('error');
    await expect.poll(() => text(f.page, 'access')).toBe('error');
    expect(await text(f.page, 'gate')).toBe('rechecking');
    expect(await text(f.page, 'voice')).toBe('connected');
    expect(await f.page.getByRole('textbox').inputValue()).toBe('Manager draft');
    expect(await send(f.page).getAttribute('aria-disabled')).toBe('true');
    expect(f.errors).toEqual([]);
  } finally {
    await f.page.close();
  }
}, 60_000);
