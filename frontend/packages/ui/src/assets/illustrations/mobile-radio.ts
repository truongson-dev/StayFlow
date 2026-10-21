import type { SvgAssetSource } from '../types';

// Penpot Mobile M15 / Channel 1 radio: 7ac79aa2-c6f8-8083-8008-9c7ddec54523.
// Original strokes translated to a local viewBox so Android renders them correctly.
// Strokes use the brand primary teal (#186E88, the `primary` token), not the export's blue (R7-android-19).
const xml =
  '<svg width="30" height="28" viewBox="0 0 30 28" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5.79272460938,24.2065429688C0.735595703125,19.1499023438,0.735595703125,10.8502197266,5.79272460938,5.79357910156" fill="none" stroke-width="1.5" stroke="#186E88" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><path d="M9.5537109375,20.4466552734C6.57104492188,17.4643554688,6.57104492188,12.5357666016,9.5537109375,9.42419433594" fill="none" stroke-width="1.5" stroke="#186E88" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><ellipse cx="15" cy="15" rx="2.5935162094765474" ry="2.59351620947632" fill="none" stroke-width="1.5" stroke="#186E88" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><path d="M20.4462890625,9.55346679688C23.4289550781,12.5356445312,23.4289550781,17.4643554688,20.4462890625,20.5758056641" fill="none" stroke-width="1.5" stroke="#186E88" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /><path d="M24.20703125,5.79357910156C29.2644042969,10.8502197266,29.2644042969,19.01953125,24.20703125,24.0773925781" fill="none" stroke-width="1.5" stroke="#186E88" stroke-opacity="1" stroke-linecap="round" stroke-linejoin="round" /></svg>';
export const mobileRadioAsset: SvgAssetSource = {
  xml,
  width: 26,
  height: 26,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};

// M11 uses the same radio glyph in white on the primary channel tile.
const onPrimaryXml = xml.replaceAll('#186E88', '#ffffff');
export const mobileRadioOnPrimaryAsset: SvgAssetSource = {
  xml: onPrimaryXml,
  width: 26,
  height: 26,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(onPrimaryXml);
  },
};
