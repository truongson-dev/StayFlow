// Reused from diid-ui-vibe/generated/penpot/extension/assets/flow02-wave-band.svg.
import type { SvgAssetSource } from '../types';
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" width="307" height="90" viewBox="0 0 307 90" role="img" aria-labelledby="wave-band-title">\n  <title id="wave-band-title">Print reference blue wave band</title>\n  <desc>Transparent vector decoration only; position above the greeting in E18. No greeting, labels, controls or paper surface are embedded.</desc>\n  <path d="M0 20C41 15 61 51 111 39S171 -4 209 14S258 60 307 47V54C253 65 230 38 207 26S164 18 115 43S48 46 0 40Z" fill="#D8ECFF" fill-opacity=".48"/>\n  <path d="M0 56C43 49 61 26 105 29S179 51 213 34S269 6 307 5V22C266 22 251 42 214 43S158 36 111 39S37 69 0 74Z" fill="#E8F4FF" fill-opacity=".48"/>\n  <g fill="none" stroke="#91C9FF" stroke-width=".55" stroke-opacity=".64">\n    <path d="M0 19C43 12 65 55 115 38S175 -8 213 15S262 60 307 47"/>\n    <path d="M0 22C43 15 65 53 115 39S175 -3 213 18S262 59 307 48"/>\n    <path d="M0 25C43 18 65 51 115 40S175 2 213 21S262 58 307 49"/>\n    <path d="M0 28C43 21 65 49 115 41S175 7 213 24S262 57 307 50"/>\n    <path d="M0 31C43 24 65 47 115 42S175 12 213 27S262 56 307 51"/>\n    <path d="M0 34C43 27 65 45 115 43S175 17 213 30S262 55 307 52"/>\n    <path d="M0 37C43 30 65 43 115 44S175 22 213 33S262 54 307 53"/>\n    <path d="M0 40C43 33 65 41 115 45S175 27 213 36S262 53 307 54"/>\n    <path d="M0 43C43 36 65 39 115 46S175 32 213 39S262 52 307 55"/>\n    <path d="M0 46C43 39 65 37 115 47S175 37 213 42S262 51 307 56"/>\n    <path d="M0 54C48 49 66 22 110 29S176 49 216 34S273 5 307 5"/>\n    <path d="M0 61C48 55 66 27 110 32S176 48 216 37S273 13 307 14"/>\n    <path d="M0 68C48 61 66 32 110 35S176 47 216 40S273 21 307 23"/>\n    <path d="M0 75C48 67 66 37 110 38S176 46 216 43S273 29 307 32"/>\n  </g>\n</svg>\n';
export const printWaveBandAsset: SvgAssetSource = {
  xml,
  width: 307,
  height: 90,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
