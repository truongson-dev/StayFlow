import type { SvgAssetSource } from '../types';

// Decorative, static brand waves; one asset for web and native login.
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 64"><path fill="#186e88" fill-opacity=".045" d="M0 4C70 4 90 59 190 48S355-2 440 20V64H0Z"/><path fill="#186e88" fill-opacity=".055" d="M0 34C90 0 146 8 224 34S360 60 440 28V50C345 77 298 52 218 43S68 29 0 62Z"/></svg>';
export const loginWaveAsset: SvgAssetSource = {
  xml,
  width: 440,
  height: 64,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
