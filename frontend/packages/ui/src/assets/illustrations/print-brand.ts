// Reused from diid-ui-vibe/generated/penpot/extension/assets/flow02-brand-mark-blue.svg.
import type { SvgAssetSource } from '../types';
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-labelledby="brand-blue-title">\n  <title id="brand-blue-title">Blue reference brand monogram</title>\n  <desc>Vector interpretation of the DiD reference monogram. Brand text remains an editable HeroUI text slot outside this asset.</desc>\n  <path fill="#0875FF" d="M7 7H15V57H7ZM22 7H33C47 7 58 18 58 32S47 57 33 57H22L25 49H33C42.4 49 50 41.4 50 32S42.4 15 33 15H25Z"/>\n</svg>\n';
export const printBrandAsset: SvgAssetSource = {
  xml,
  width: 64,
  height: 64,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
