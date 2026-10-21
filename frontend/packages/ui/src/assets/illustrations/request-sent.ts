import type { SvgAssetSource } from '../types';

// Original text-free artwork for the "request sent" dialog: a reception desk with a mailed request, a bell and a plant.
const xml =
  '<svg xmlns="http://www.w3.org/2000/svg" width="440" height="300" viewBox="0 0 220 150" fill="none"><defs><linearGradient id="rs-desk" x2="0" y2="1"><stop stop-color="#D6E7FB"/><stop offset="1" stop-color="#B4D0F3"/></linearGradient></defs><ellipse cx="110" cy="136" rx="92" ry="5" fill="#DCE9F8" opacity=".7"/><rect x="24" y="96" width="172" height="8" rx="2" fill="#EEF5FF" stroke="#9EC1EA" stroke-width="1"/><rect x="28" y="104" width="164" height="30" fill="url(#rs-desk)" stroke="#9EC1EA" stroke-width="1"/><rect x="28" y="104" width="22" height="30" fill="#BAD6F6" stroke="#9EC1EA" stroke-width="1"/><rect x="56" y="110" width="130" height="20" rx="1.5" fill="#DFECFB" stroke="#9EC1EA" stroke-width=".8"/><path d="M36 96 38 82H52L54 96Z" fill="#FFFFFF" stroke="#9EC1EA" stroke-width="1"/><path d="M45 82V58M45 76C38 74 34 68 33 60 40 61 44 68 45 76ZM45 70C52 68 56 62 57 54 50 55 46 62 45 70ZM45 64C41 59 40 52 42 45 46 50 47 57 45 64Z" stroke="#7FA9DE" stroke-width="1" fill="#A9CBF3"/><rect x="74" y="62" width="62" height="34" fill="#C4DBF6" stroke="#8FB6E4" stroke-width="1"/><rect x="82" y="44" width="46" height="38" rx="2" fill="#FFFFFF" stroke="#9EC1EA" stroke-width="1"/><path d="M88 54H118M88 61H114M88 68H108" stroke="#B9D2EE" stroke-width="1.6" stroke-linecap="round"/><path d="M74 63 105 84 136 63V96H74Z" fill="#D8E8FB" stroke="#8FB6E4" stroke-width="1" stroke-linejoin="round"/><circle cx="136" cy="58" r="11" fill="#12809C" stroke="#FFFFFF" stroke-width="2"/><path d="m131 58.5 3.4 3.4 6-7" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect x="150" y="90" width="34" height="5" rx="2.5" fill="#E8B84E" stroke="#C99A32" stroke-width=".8"/><path d="M154 90a13 13 0 0 1 26 0Z" fill="#82B5EC" stroke="#5B97DB" stroke-width="1"/><path d="M160 84a8 8 0 0 1 4-6" stroke="#EAF4FF" stroke-width="1.6" stroke-linecap="round"/><rect x="165" y="73" width="4" height="4" rx="1" fill="#E8B84E" stroke="#C99A32" stroke-width=".6"/></svg>';
export const requestSentAsset: SvgAssetSource = {
  xml,
  width: 220,
  height: 150,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
