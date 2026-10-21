import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { browserOptions } from './browser-fixture';
import { startPwaComponentHost } from './pwa-host';

it.runIf(process.env.FE_NOT_FOUND_PWA_BROWSER_TEST === '1')(
  'renders the shared PWA 404 for an unmatched route, without entering a guest session',
  async () => {
    const { origin, stop } = await startPwaComponentHost();
    const browser = await chromium.launch(browserOptions());
    try {
      await mkdir(resolve('test-results'), { recursive: true });
      for (const width of [1440, 390]) {
        const page = await browser.newPage({
          viewport: { width, height: width === 1440 ? 900 : 844 },
          locale: 'vi-VN',
          reducedMotion: 'reduce',
        });
        const errors = [];
        const requests = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('request', (request) => {
          if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url());
        });
        const response = await page.goto(`${origin}/does-not-exist`);
        expect(response.status()).toBe(404);
        await page.getByRole('heading', { name: 'Không tìm thấy trang', exact: true }).waitFor();
        await page.getByText('Đường dẫn này không tồn tại hoặc đã được chuyển đi.', { exact: true }).waitFor();
        expect(
          await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        ).toBe(true);
        expect(decodeURIComponent(await page.getByRole('main').locator('img').getAttribute('src'))).not.toContain(
          '@keyframes',
        );
        await page.screenshot({ path: resolve(`test-results/not-found-pwa-${width}.png`) });
        expect(requests).toEqual([]);
        expect(errors).toEqual([]);
        await page.getByRole('button', { name: 'Về trang chính', exact: true }).click();
        await expect.poll(() => new URL(page.url()).pathname).toBe('/');
        await page.close();
      }
    } finally {
      await browser.close();
      await stop();
    }
  },
  120_000,
);
