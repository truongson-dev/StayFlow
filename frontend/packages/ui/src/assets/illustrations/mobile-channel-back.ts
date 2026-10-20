import type { SvgAssetSource } from '../types';

// Penpot Mobile M16: 7ac79aa2-c6f8-8083-8008-9c7f3ed93161. Original strokes in local coordinates.
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 13 13" width="13" height="13" fill="none"><path d="M9.75,13L3.25,6.5L9.75,0" fill="none" stroke="#000e44" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>';
export const mobileChannelBackAsset: SvgAssetSource = {
  xml,
  width: 13,
  height: 13,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
