import type { SvgAssetSource } from '../types';

// Two oversized StayFlow operations rings sit behind the illustrations and intentionally continue past the right edge.
// The viewport clips them into open arcs while the brand message remains readable on the left.
const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="390" height="248" viewBox="0 0 390 248" fill="none">
  <defs>
    <linearGradient id="chartBar" x1="0" y1="1" x2="1" y2="0">
      <stop stop-color="#176F87"/><stop offset="1" stop-color="#3CCBD3"/>
    </linearGradient>
    <linearGradient id="orbitOuter" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#186E88" stop-opacity=".48"/>
      <stop offset="52%" stop-color="#55B7C6" stop-opacity=".22"/>
      <stop offset="100%" stop-color="#BDE9EE" stop-opacity=".04"/>
    </linearGradient>
    <linearGradient id="orbitInner" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#186E88" stop-opacity=".62"/>
      <stop offset="52%" stop-color="#45AFC0" stop-opacity=".28"/>
      <stop offset="100%" stop-color="#BDE9EE" stop-opacity=".06"/>
    </linearGradient>
    <filter id="softShadow" x="-35%" y="-35%" width="170%" height="190%">
      <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#134A5A" flood-opacity=".14"/>
    </filter>
  </defs>

  <ellipse cx="318" cy="122" rx="142" ry="142" stroke="url(#orbitOuter)" stroke-width="1.2"/>
  <ellipse cx="318" cy="122" rx="104" ry="104" stroke="url(#orbitInner)" stroke-width="1.2"/>

  <g id="growth" transform="translate(237 194) scale(.78)" filter="url(#softShadow)">
    <path d="M3 45h86" stroke="#CAE2E4" stroke-width="4" stroke-linecap="round"/>
    <rect x="12" y="28" width="16" height="17" rx="3" fill="#C8E9EA"/>
    <rect x="35" y="18" width="16" height="27" rx="3" fill="#7CCDD2"/>
    <rect x="58" y="5" width="16" height="40" rx="3" fill="url(#chartBar)"/>
    <path d="m8 18 18-8 14 5L68-2" stroke="#10AFC0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="m60-4 10 1-4 9" stroke="#10AFC0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;

export const loginOrbitAsset: SvgAssetSource = {
  xml,
  width: 390,
  height: 248,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
