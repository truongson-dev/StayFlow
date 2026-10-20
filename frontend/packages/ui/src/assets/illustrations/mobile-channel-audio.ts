import type { SvgAssetSource } from '../types';

// Penpot Mobile M07 / Channel audio: 7ac79aa2-c6f8-8083-8008-9c6d3d97b41d.
// Original strokes translated to a local viewBox so Android renders them correctly.
const xml =
  '<svg width="34" height="32.493" viewBox="0 0 34 32.493" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2,14.0014648438L2,18.4992675781" fill="none" stroke-width="1.5" stroke="#00ac60" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><path d="M7.99700164795,8.00451660156L7.99700164795,24.4962158203" fill="none" stroke-width="1.5" stroke="#00ac60" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><path d="M13.9940032959,3.50671386719L13.9940032959,30.4931640625" fill="none" stroke-width="1.5" stroke="#00ac60" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><path d="M19.9910049438,11.0030517578L19.9910049438,21.4978027344" fill="none" stroke-width="1.5" stroke="#00ac60" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><path d="M25.9880065918,6.50524902344L25.9880065918,25.9954833984" fill="none" stroke-width="1.5" stroke="#00ac60" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><path d="M31.9850082397,14.0014648438L31.9850082397,18.4992675781" fill="none" stroke-width="1.5" stroke="#00ac60" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /></svg>';
export const mobileChannelAudioAsset: SvgAssetSource = {
  xml,
  width: 30,
  height: 30,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
