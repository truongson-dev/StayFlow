import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { browserOptions } from './browser-fixture';
const url = process.env.UI_FEEDBACK_URL && new URL('onboarding.html', process.env.UI_FEEDBACK_URL).href;
it.runIf(Boolean(url))(
  'guides once per account and platform, replays without writes, and preserves drafts at narrow widths',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url!);
      const dialog = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow' });
      await dialog.getByRole('heading', { name: 'Làm quen với StayFlow', exact: true }).waitFor();
      await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await dialog.getByText('Theo dõi từng phòng', { exact: true }).waitFor();
      const box = await dialog.locator('[data-onboarding-card]').boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(12);
      expect(box!.x + box!.width).toBeLessThanOrEqual(308);
      await mkdir('artifacts/onboarding', { recursive: true });
      await page.screenshot({ path: 'artifacts/onboarding/guide-320.png' });
      await dialog.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
      await dialog.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await dialog.getByText('Theo dõi từng phòng', { exact: true }).waitFor();
      await dialog.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
      await dialog.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
      await expect.poll(() => page.getByTestId('writes').textContent()).toBe('1');
      expect(await page.getByLabel('Công việc chưa lưu').inputValue()).toBe('Ghi chú đang soạn');
      await page.reload();
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).waitFor();
      expect(await dialog.count()).toBe(0);
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
      await dialog.press('Escape');
      expect(await page.getByTestId('writes').textContent()).toBe('0');
      await page.getByRole('button', { name: 'Đổi tài khoản', exact: true }).click();
      await dialog.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await expect.poll(() => page.getByTestId('writes').textContent()).toBe('1');
      await page.getByRole('button', { name: 'Đổi nền tảng', exact: true }).click();
      await dialog.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await expect.poll(() => page.getByTestId('writes').textContent()).toBe('2');
      await page.getByRole('button', { name: 'Đổi nền tảng', exact: true }).click();
      await dialog.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await expect.poll(() => page.getByTestId('writes').textContent()).toBe('3');
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
      await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await page.screenshot({ path: 'artifacts/onboarding/guide-1440.png' });
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  },
  60000,
);
it.runIf(Boolean(url))(
  'metadata failure leaves operations available and manual replay usable',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage();
      await page.goto(url! + '?metadata-error');
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).waitFor();
      await page.getByLabel('Công việc chưa lưu').fill('Tiếp tục vận hành');
      expect(await page.getByRole('dialog').count()).toBe(0);
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
      await page.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      expect(await page.getByLabel('Công việc chưa lưu').inputValue()).toBe('Tiếp tục vận hành');
    } finally {
      await browser.close();
    }
  },
  60000,
);

it.runIf(Boolean(url))(
  'keeps a failed finish recoverable without blocking operations or retrying another account',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage();
      await page.goto(url! + '?save-error');
      await page.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      const retry = page.getByRole('button', { name: 'Thử lưu lại', exact: true });
      await retry.waitFor();
      expect(await page.getByTestId('writes').textContent()).toBe('1');
      await page.getByLabel('Công việc chưa lưu').fill('Vẫn tiếp tục vận hành');
      await page.evaluate(() => history.replaceState(null, '', 'onboarding.html'));
      await retry.click();
      await expect.poll(() => page.getByTestId('writes').textContent()).toBe('2');
      await expect.poll(() => retry.count()).toBe(0);
      await page.reload();
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).waitFor();
      expect(await page.getByRole('dialog').count()).toBe(0);
      await page.getByRole('button', { name: 'Đổi tài khoản', exact: true }).click();
      await page.getByRole('button', { name: 'Bỏ qua', exact: true }).waitFor();
      expect(await retry.count()).toBe(0);
    } finally {
      await browser.close();
    }
  },
  60000,
);
it.runIf(Boolean(url))(
  'isolates an in-flight save from the next signed-in account',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage();
      await page.goto(url! + '?slow-save');
      await page.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await page.getByRole('button', { name: 'Đổi tài khoản', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText('Làm quen với StayFlow', { exact: true }).waitFor();
      await page.waitForFunction(() => localStorage.getItem('guide:first:CONSOLE') === 'SKIPPED');
      expect(await dialog.isVisible()).toBe(true);
      expect(await page.getByTestId('writes').textContent()).toBe('1');
      await dialog.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await page.waitForFunction(() => localStorage.getItem('guide:second:CONSOLE') === 'SKIPPED');
      await page.getByRole('button', { name: 'Đổi tài khoản', exact: true }).click();
      expect(await dialog.count()).toBe(0);
    } finally {
      await browser.close();
    }
  },
  60000,
);
it.runIf(Boolean(url))(
  'tracks replaced or removed targets, traps focus, restores it and keeps narrow actions visible',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 480, height: 640 }, reducedMotion: 'reduce' });
      const errors: string[] = [];
      const navigation: string[] = [];
      const consoleErrors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame()) navigation.push(frame.url());
      });
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      await page.goto(url!);
      const dialog = page.getByRole('dialog');
      try {
        await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      } catch (error) {
        await mkdir('artifacts/onboarding', { recursive: true });
        const state = await page.evaluate(async () => {
          const source = '/@onboarding-fixture';
          const fixture = await import(/* @vite-ignore */ source);
          return {
            body: document.body.innerText,
            queries: fixture.inspectOnboardingFixture(),
            storage: { ...localStorage },
          };
        });
        await writeFile(
          'artifacts/onboarding/missing-welcome.json',
          JSON.stringify({ navigation, errors, consoleErrors, state }, null, 2),
        );
        await page.screenshot({ path: 'artifacts/onboarding/missing-welcome.png' });
        throw error;
      }
      await expect.poll(() => dialog.locator('[class*="spotlight"]').count()).toBe(1);
      // Programmatic changes model an external permission/layout refresh, not a user click through the modal.
      await page
        .getByRole('button', { name: 'Ẩn điểm hướng dẫn', exact: true })
        .evaluate((node: HTMLElement) => node.click());
      await expect.poll(() => dialog.locator('[class*="spotlight"]').count()).toBe(0);
      await page
        .getByRole('button', { name: 'Ẩn điểm hướng dẫn', exact: true })
        .evaluate((node: HTMLElement) => node.click());
      await expect.poll(() => dialog.locator('[class*="spotlight"]').count()).toBe(1);
      await page
        .getByRole('button', { name: 'Thay điểm hướng dẫn', exact: true })
        .evaluate((node: HTMLElement) => node.click());
      await page.getByRole('button', { name: 'Phòng 102 · Sẵn sàng', exact: true }).waitFor();
      const marker = dialog.locator('[class*="spotlight"]');
      const target = page.getByRole('button', { name: 'Phòng 102 · Sẵn sàng', exact: true });
      await expect
        .poll(async () => {
          const box = await marker.boundingBox();
          const room = await target.boundingBox();
          return Math.abs(box!.y - room!.y + 4);
        })
        .toBeLessThan(1);
      for (let index = 0; index < 8; index++) {
        await page.keyboard.press('Tab');
        expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
      }
      await mkdir('artifacts/onboarding', { recursive: true });
      await page.screenshot({ path: 'artifacts/onboarding/guide-480.png' });
      await page.setViewportSize({ width: 320, height: 320 });
      await expect
        .poll(async () => {
          const footer = await dialog.getByRole('button', { name: 'Tiếp theo', exact: true }).boundingBox();
          return Boolean(footer && footer.x >= 12 && footer.y + footer.height <= 308);
        })
        .toBe(true);
      await dialog.press('Escape');
      await expect.poll(() => dialog.count()).toBe(0);
      const replay = page.getByRole('button', { name: 'Hướng dẫn', exact: true });
      await replay.click();
      await dialog.press('Escape');
      expect(await replay.evaluate((node) => document.activeElement === node)).toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  },
  60000,
);
it.runIf(Boolean(url))(
  'finishes a welcome directly when no permitted targets are available',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage();
      await page.goto(url! + '?empty-steps');
      await page.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
      await expect.poll(() => page.getByTestId('writes').textContent()).toBe('1');
      expect(await page.getByRole('dialog').count()).toBe(0);
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
      await page.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
      expect(await page.getByTestId('writes').textContent()).toBe('1');
    } finally {
      await browser.close();
    }
  },
  60000,
);

it.runIf(Boolean(url))(
  'waits for operational dialogs and resumes without interrupting their draft or focus',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage();
      await page.goto(url! + '?operational-dialog');
      const operation = page.getByRole('dialog', { name: 'Công việc đang xử lý', exact: true });
      const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
      await operation.getByLabel('Ghi chú nghiệp vụ').fill('Không được gián đoạn');
      expect(await guide.count()).toBe(0);
      await operation.getByRole('button', { name: 'Đóng công việc', exact: true }).click();
      await guide.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await guide.getByText('Theo dõi từng phòng', { exact: true }).waitFor();
      await page
        .getByRole('button', { name: 'Mở công việc', exact: true })
        .evaluate((node: HTMLElement) => node.click());
      await expect.poll(() => guide.count()).toBe(0);
      expect(await operation.getByLabel('Ghi chú nghiệp vụ').inputValue()).toBe('Không được gián đoạn');
      expect(await operation.evaluate((node) => node.contains(document.activeElement))).toBe(true);
      expect(await page.getByTestId('writes').textContent()).toBe('0');
      await operation.getByRole('button', { name: 'Đóng công việc', exact: true }).click();
      await guide.getByText('Theo dõi từng phòng', { exact: true }).waitFor();
      await guide.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await expect.poll(() => page.getByTestId('writes').textContent()).toBe('1');
    } finally {
      await browser.close();
    }
  },
  60000,
);

it.runIf(Boolean(url))(
  'selects chapters, shows readonly examples, follows target aliases and pauses without skipping',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(url! + '?chapters');
      const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
      await guide.getByRole('button', { name: 'Ca làm và công việc 1 bước', exact: true }).click();
      await guide.getByRole('heading', { name: 'Theo dõi ca làm', exact: true }).waitFor();
      expect(await guide.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1');
      expect(await guide.getByRole('progressbar').getAttribute('aria-valuemax')).toBe('1');
      await guide.getByRole('button', { name: 'Để sau', exact: true }).click();
      await expect.poll(() => guide.count()).toBe(0);
      expect(await page.getByTestId('guide-events').textContent()).toBe('["select:2","pause"]');
      expect(await page.getByTestId('writes').textContent()).toBe('0');
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
      await guide.getByRole('button', { name: 'Tiếp tục hướng dẫn', exact: true }).click();
      await guide.getByRole('heading', { name: 'Theo dõi ca làm', exact: true }).waitFor();
      await guide.getByRole('button', { name: 'Quay lại', exact: true }).click();
      await guide.getByRole('heading', { name: 'Đọc thông tin lưu trú', exact: true }).waitFor();
      expect(await guide.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('2');
      expect(await guide.getByRole('progressbar').getAttribute('aria-valuemax')).toBe('2');
      const example = guide.getByTestId('onboarding-example');
      expect(await example.innerText()).toContain('Minh họa');
      expect(await example.innerText()).toContain('Khách minh họa');
      expect(await example.locator('input,textarea,button,select').count()).toBe(0);
      const target = page.getByRole('button', { name: 'Phòng 101 · Đang có khách', exact: true });
      await expect
        .poll(async () => {
          const box = await guide.locator('[class*="spotlight"]').boundingBox();
          const room = await target.boundingBox();
          return box && room ? Math.abs(box.y - room.y + 4) : Infinity;
        })
        .toBeLessThan(1);
      await mkdir('artifacts/onboarding', { recursive: true });
      await page.screenshot({ path: 'artifacts/onboarding/chapter-example-320.png' });
      await page.setViewportSize({ width: 320, height: 320 });
      for (const name of ['Quay lại', 'Để sau', 'Tiếp theo']) {
        await expect
          .poll(async () => {
            const box = await guide.getByRole('button', { name, exact: true }).boundingBox();
            return Boolean(box && box.x >= 12 && box.x + box.width <= 308 && box.y + box.height <= 308);
          })
          .toBe(true);
      }
      await guide.getByRole('button', { name: 'Để sau', exact: true }).click();
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
      await guide.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      await guide.getByRole('heading', { name: 'Theo dõi từng phòng', exact: true }).waitFor();
      await guide.press('Escape');
      await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
      await guide.getByRole('button', { name: 'Tiếp tục hướng dẫn', exact: true }).click();
      await guide.getByTestId('onboarding-skip').click();
      expect(await page.getByTestId('guide-events').textContent()).toBe(
        '["select:2","pause","resume","pause","select:0","pause","resume","skip"]',
      );
      expect(await page.getByLabel('Công việc chưa lưu').inputValue()).toBe('Ghi chú đang soạn');
      expect(await page.getByTestId('writes').textContent()).toBe('0');
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  },
  60000,
);

it.runIf(Boolean(url))(
  'follows a late-loading descendant and falls back safely for invalid or missing selectors',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 480, height: 800 }, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(url! + '?descendant');
      const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
      await guide.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      const marker = guide.locator('[class*="spotlight"]');
      const workspace = page.getByTestId('search-workspace');
      const tracks = async (target: typeof workspace) => {
        const box = await marker.boundingBox();
        const actual = await target.boundingBox();
        return box && actual ? Math.abs(box.x - actual.x + 4) + Math.abs(box.width - actual.width - 8) : Infinity;
      };
      await expect.poll(() => tracks(workspace)).toBeLessThan(1);
      await page
        .getByRole('button', { name: 'Hiện ô tìm kiếm', exact: true })
        .evaluate((node: HTMLElement) => node.click());
      const input = page.getByLabel('Tìm phòng thật', { exact: true });
      await expect.poll(() => tracks(input)).toBeLessThan(1);
      expect(await input.inputValue()).toBe('Phòng 101');
      await guide.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
      await guide.getByRole('heading', { name: 'Danh sách phòng', exact: true }).waitFor();
      await expect.poll(() => tracks(workspace)).toBeLessThan(1);
      await guide.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
      await guide.getByRole('heading', { name: 'Tổng quan phòng', exact: true }).waitFor();
      await expect.poll(() => tracks(workspace)).toBeLessThan(1);
      expect(await input.inputValue()).toBe('Phòng 101');
      expect(await page.getByTestId('writes').textContent()).toBe('0');
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  },
  60000,
);

it.runIf(Boolean(url))(
  'keeps title and readonly charge rows visible over a broad workspace without scrolling',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
      await page.goto(url! + '?broad-workspace');
      const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
      await guide.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      const title = guide.getByRole('heading', { name: 'Lễ tân quyết định phí phát sinh', exact: true });
      const example = guide.getByTestId('onboarding-example');
      const footer = guide.getByRole('button', { name: 'Hoàn tất', exact: true });
      await expect
        .poll(async () => {
          const a = await title.boundingBox();
          const b = await example.boundingBox();
          const c = await footer.boundingBox();
          return Boolean(
            a && b && c && a.y >= 12 && a.y + a.height <= b.y && b.y + b.height <= c.y && c.y + c.height <= 988,
          );
        })
        .toBe(true);
      expect(await example.innerText()).toContain('Một ly thủy tinh bị nứt');
      expect(await example.innerText()).toContain('Còn phải thu');
      expect(
        await example.evaluate((node) => {
          let parent = node.parentElement;
          while (parent && !parent.hasAttribute('data-onboarding-card')) {
            if (parent.scrollHeight > parent.clientHeight && parent.scrollTop !== 0) return false;
            parent = parent.parentElement;
          }
          return true;
        }),
      ).toBe(true);
      await mkdir('artifacts/onboarding', { recursive: true });
      await page.screenshot({ path: 'artifacts/onboarding/broad-workspace-example.png' });
      await page.setViewportSize({ width: 320, height: 640 });
      await expect
        .poll(async () => {
          const a = await title.boundingBox();
          const c = await footer.boundingBox();
          return Boolean(a && c && a.y >= 12 && a.y + a.height < c.y && c.y + c.height <= 628);
        })
        .toBe(true);
    } finally {
      await browser.close();
    }
  },
  60000,
);

it.runIf(Boolean(url))(
  'moves Next and Back continuously from the existing card without replaying entrance motion',
  async () => {
    const browser = await chromium.launch(browserOptions());
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, reducedMotion: 'no-preference' });
      await page.goto(url! + '?chapters');
      const guide = page.getByRole('dialog', { name: 'Hướng dẫn sử dụng StayFlow', exact: true });
      await guide.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
      const card = guide.locator('[data-onboarding-card]');
      const original = await card.elementHandle();
      const content = await card.locator(':scope > div').elementHandle();
      await expect.poll(() => card.getAttribute('data-moving')).toBe('true');
      await expect.poll(() => card.evaluate((node) => node.getAnimations().length)).toBe(0);
      await guide.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
      expect(await card.evaluate((node, before) => node === before, original)).toBe(true);
      expect(await card.locator(':scope > div').evaluate((node, before) => node === before, content)).toBe(true);
      expect(await card.locator(':scope > div').evaluate((node) => globalThis.getComputedStyle(node).opacity)).toBe(
        '1',
      );
      await expect.poll(() => card.evaluate((node) => node.getAnimations().length)).toBe(0);
      const before = await card.boundingBox();
      const next = await guide.getByRole('button', { name: 'Tiếp theo', exact: true }).elementHandle();
      const frames = await page.evaluate(
        async ({ node, button }) => {
          (button as HTMLElement).click();
          const samples: { x: number; y: number; opacity: string }[] = [];
          for (let frame = 0; frame < 24; frame++) {
            await new Promise<void>((resolve) => globalThis.requestAnimationFrame(() => resolve()));
            const box = node!.getBoundingClientRect();
            samples.push({ x: box.x, y: box.y, opacity: globalThis.getComputedStyle(node!).opacity });
          }
          return samples;
        },
        { node: original, button: next },
      );
      const end = frames.at(-1)!;
      expect(Math.hypot(end.x - before!.x, end.y - before!.y)).toBeGreaterThan(30);
      expect(Math.hypot(frames[0]!.x - before!.x, frames[0]!.y - before!.y)).toBeLessThan(80);
      expect(new Set(frames.map((frame) => `${Math.round(frame.x)},${Math.round(frame.y)}`)).size).toBeGreaterThan(3);
      expect(frames.every((frame) => frame.opacity === '1')).toBe(true);
      expect(frames.every((frame) => frame.x >= Math.min(before!.x, end.x) - 2)).toBe(true);
      const back = await guide.getByRole('button', { name: 'Quay lại', exact: true }).elementHandle();
      const returned = await page.evaluate(
        async ({ node, button }) => {
          (button as HTMLElement).click();
          await new Promise<void>((resolve) => globalThis.requestAnimationFrame(() => resolve()));
          const box = node!.getBoundingClientRect();
          return { x: box.x, y: box.y, connected: node!.isConnected };
        },
        { node: original, button: back },
      );
      expect(returned.connected).toBe(true);
      expect(Math.hypot(returned.x - end.x, returned.y - end.y)).toBeLessThan(80);
      await guide.getByRole('heading', { name: 'Đọc thông tin lưu trú', exact: true }).waitFor();
    } finally {
      await browser.close();
    }
  },
  60000,
);
