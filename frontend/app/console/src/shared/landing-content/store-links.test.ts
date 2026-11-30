import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { STORE_QR_FILE, STORE_URL, type StoreKind } from './store-links';

const qrDir = fileURLToPath(new URL('../../../public/landing-page/qr', import.meta.url));
const kinds = Object.keys(STORE_URL) as StoreKind[];

describe('store links', () => {
  it('open the stores the apps check for updates against', async () => {
    const { officialStoreUrls } = await import('@repo/shared/config');
    expect(STORE_URL).toEqual({
      appStore: officialStoreUrls.IOS,
      playStore: officialStoreUrls.ANDROID,
      chrome: officialStoreUrls.EXTENSION,
    });
  });

  it('follow the official store links instead of repeating them', async () => {
    vi.resetModules();
    vi.doMock('@repo/shared/config', () => ({
      officialStoreUrls: {
        ANDROID: 'https://play.example/details?id=app',
        IOS: 'https://apps.example/app/id42',
        EXTENSION: 'https://chrome.example/detail/ext',
      },
    }));
    try {
      const changed = await import('./store-links');
      expect(changed.STORE_URL).toEqual({
        appStore: 'https://apps.example/app/id42',
        playStore: 'https://play.example/details?id=app',
        chrome: 'https://chrome.example/detail/ext',
      });
    } finally {
      vi.doUnmock('@repo/shared/config');
      vi.resetModules();
    }
  });
});

describe('store QR images', () => {
  it('has one distinct image per download link', () => {
    expect(Object.keys(STORE_QR_FILE).sort()).toEqual([...kinds].sort());
    expect(new Set(Object.values(STORE_QR_FILE)).size).toBe(kinds.length);
  });

  it.each(kinds)('draws the current %s link', (kind) => {
    const file = `${qrDir}/${STORE_QR_FILE[kind]}`;
    expect(existsSync(file), 'run: pnpm --filter @repo/console generate-store-qr').toBe(true);
    const svg = readFileSync(file, 'utf8');
    expect(svg).toContain(`<desc>${STORE_URL[kind]}</desc>`);
  });
});
