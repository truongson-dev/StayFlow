import type { SvgAssetSource } from '../types';

// Penpot Mobile M15 / Close icon: 7ac79aa2-c6f8-8083-8008-9c7dd22e5301.
// Original strokes translated from canvas (3960, 1438) to a local viewBox.
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M14,0L0,14M0,0L14,14" stroke="#243c67" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>';

export const mobileCloseAsset: SvgAssetSource = {
  xml,
  width: 14,
  height: 14,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
