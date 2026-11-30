import type { MetadataRoute } from 'next';
import type { Locale } from '@repo/shared/i18n';
import { uiMessages, uiMessagesKo } from '../../shared/guest-copy';

// Static manifest copy uses the same catalogs without importing the React translation provider.
const description = 'Gọi dịch vụ trong kỳ lưu trú';

export function guestManifest(locale: Locale, basePath: string): MetadataRoute.Manifest {
  const appPath = basePath || '/';
  return {
    id: appPath,
    name: 'StayFlow',
    short_name: 'StayFlow',
    description: locale === 'vi' ? description : (locale === 'en' ? uiMessages : uiMessagesKo)[description],
    lang: locale,
    start_url: appPath,
    scope: appPath,
    display: 'standalone',
    icons: [
      { src: `${basePath}/pwa-192x192.png`, sizes: '192x192', type: 'image/png' },
      { src: `${basePath}/pwa-512x512.png`, sizes: '512x512', type: 'image/png' },
      { src: `${basePath}/maskable-icon-512x512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

export function guestManifestResponse(request: Request, basePath: string): Response {
  const requested = new URL(request.url).searchParams.get('lang');
  const locale = requested === 'en' || requested === 'ko' ? requested : 'vi';
  return Response.json(guestManifest(locale, basePath), {
    headers: {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Content-Language': locale,
    },
  });
}
