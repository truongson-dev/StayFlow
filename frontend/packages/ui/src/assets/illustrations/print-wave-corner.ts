// Reused from diid-ui-vibe/generated/penpot/extension/assets/flow02-wave-corner.svg.
import type { SvgAssetSource } from '../types';
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44" role="img" aria-labelledby="wave-corner-title">\n  <title id="wave-corner-title">Print reference lower left wave corner</title>\n  <desc>Pure vector corner decoration. Mirror horizontally for the lower right corner; leave the paper and text outside this asset.</desc>\n  <g fill="none" stroke="#83BFFF" stroke-width=".6" stroke-opacity=".8">\n    <path d="M0 2C20 5 15 21 30 25S36 38 43 44"/>\n    <path d="M0 5C17 8 14 22 28 28S33 39 40 44"/>\n    <path d="M0 8C14 11 13 23 25 30S31 40 37 44"/>\n    <path d="M0 11C12 13 12 25 23 32S28 41 34 44"/>\n    <path d="M0 14C10 16 10 27 21 34S26 42 31 44"/>\n    <path d="M0 17C9 19 9 29 18 35S23 42 28 44"/>\n    <path d="M0 20C8 22 8 30 16 37S20 43 25 44"/>\n    <path d="M0 23C7 25 7 32 14 38S18 43 22 44"/>\n    <path d="M0 26C6 28 6 34 12 39S15 43 19 44"/>\n    <path d="M0 29C5 31 5 35 10 40S12 43 16 44"/>\n    <path d="M0 32C4 34 4 37 8 41S9 43 13 44"/>\n    <path d="M0 35C3 37 3 39 6 42L10 44"/>\n    <path d="M0 38C2 40 3 42 7 44"/>\n    <path d="M0 41L4 44"/>\n    <path d="M0 38C9 27 17 32 18 18S29 18 29 10"/>\n    <path d="M0 42C12 28 22 31 22 20S32 19 33 13"/>\n  </g>\n</svg>\n';
export const printWaveCornerAsset: SvgAssetSource = {
  xml,
  width: 44,
  height: 44,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
