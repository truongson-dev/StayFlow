import type { SvgAssetSource } from '../types';

// Penpot Mobile M16: 7ac79aa2-c6f8-8083-8008-9c7f44f4ebc8. Original strokes in local coordinates.
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 19 19" width="19" height="19" fill="none"><path d="M6.33349609375,19L2.111328125,19C0.9453125,19,0,18.0557861328,0,16.8889160156L0,2.11108398438C0,0.944213867188,0.9453125,0,2.111328125,0L6.33349609375,0" fill="none" stroke="#ff4249" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /><path d="M13.7221679688,14.7777099609L19,9.5L13.7221679688,4.22216796875" fill="none" stroke="#ff4249" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /><path d="M19,9.5L6.33349609375,9.5" fill="none" stroke="#ff4249" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>';
export const mobileLeaveChannelAsset: SvgAssetSource = {
  xml,
  width: 19,
  height: 19,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
