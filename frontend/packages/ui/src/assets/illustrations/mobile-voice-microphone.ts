import type { SvgAssetSource } from '../types';

// Penpot Mobile M16: 7ac79aa2-c6f8-8083-8008-9c7f5f79970a. Original strokes in local coordinates.
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28" fill="none"><path d="M14,0C11.6801757812,0,9.7998046875,1.8798828125,9.7998046875,4.19995117188L9.7998046875,14C9.7998046875,16.3200683594,11.6801757812,18.1999511719,14,18.1999511719C16.3193359375,18.1999511719,18.1997070312,16.3200683594,18.1997070312,14L18.1997070312,4.19995117188C18.1997070312,1.8798828125,16.3193359375,0,14,0Z" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /><path d="M23.8002929688,11.1999511719L23.8002929688,14C23.8002929688,19.4125976562,19.4130859375,23.7999267578,14,23.7999267578C8.58740234375,23.7999267578,4.2001953125,19.4125976562,4.2001953125,14L4.2001953125,11.1999511719" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /><path d="M14,23.8000488281L14,28" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>';
export const mobileVoiceMicrophoneAsset: SvgAssetSource = {
  xml,
  width: 28,
  height: 28,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
