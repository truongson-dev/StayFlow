/* Official download pages. Each one has a QR image in `public/qr`, drawn from the link by
   `tooling/landing/generate-store-qr.mjs`. The links come from `officialStoreUrls` in `@repo/shared/config`, which the apps and
   the Console share: change one there, run the script and commit the new image. */
import { officialStoreUrls } from '@repo/shared/config';

export const STORE_URL = {
  appStore: officialStoreUrls.IOS,
  playStore: officialStoreUrls.ANDROID,
  chrome: officialStoreUrls.EXTENSION,
} as const;

export type StoreKind = keyof typeof STORE_URL;

export const STORE_QR_FILE: Record<StoreKind, string> = {
  appStore: 'app-store.svg',
  playStore: 'play-store.svg',
  chrome: 'chrome.svg',
};
