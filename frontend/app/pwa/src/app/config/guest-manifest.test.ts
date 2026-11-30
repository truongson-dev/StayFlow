import { expect, it } from 'vitest';
import { guestManifestResponse } from './guest-manifest';

it('localizes installation metadata while preserving the app identity, scope and icons', async () => {
  const manifests = [];
  for (const lang of ['vi', 'en', 'ko']) {
    const response = guestManifestResponse(
      new Request(`https://fixture.test/guest/manifest.webmanifest?lang=${lang}`),
      '/guest',
    );
    expect(response.headers.get('Content-Type')).toBe('application/manifest+json');
    expect(response.headers.get('Content-Language')).toBe(lang);
    manifests.push(await response.json());
  }
  expect(manifests.map((m) => m.lang)).toEqual(['vi', 'en', 'ko']);
  expect(manifests.map((m) => m.description)).toEqual([
    'Gọi dịch vụ trong kỳ lưu trú',
    'Request services during your stay',
    '투숙 중 서비스 요청',
  ]);
  for (const manifest of manifests) {
    expect(manifest.id).toBe('/guest');
    expect(manifest.start_url).toBe('/guest');
    expect(manifest.scope).toBe('/guest');
    expect(manifest.icons).toEqual(manifests[0].icons);
  }
});

it('falls back to Vietnamese for missing or unsupported languages, including deployment without a base path', async () => {
  for (const query of ['', '?lang=unknown']) {
    const manifest = await guestManifestResponse(
      new Request(`https://fixture.test/manifest.webmanifest${query}`),
      '',
    ).json();
    expect(manifest.lang).toBe('vi');
    expect(manifest.id).toBe('/');
    expect(manifest.icons[0].src).toBe('/pwa-192x192.png');
  }
});
