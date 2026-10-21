import type { SvgAssetSource } from '../types';

/** Original, text-free guest-room scene. A frontal room perspective keeps the bedding and furniture coherent. */
const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 330" fill="none">
<defs>
 <linearGradient id="guest-room-wall" x1="240" y1="34" x2="240" y2="236" gradientUnits="userSpaceOnUse"><stop stop-color="#FCF6EE"/><stop offset="1" stop-color="#EDE1D2"/></linearGradient>
 <linearGradient id="guest-room-floor" x1="240" y1="211" x2="240" y2="314" gradientUnits="userSpaceOnUse"><stop stop-color="#D6B494"/><stop offset="1" stop-color="#EBCBB0"/></linearGradient>
 <linearGradient id="guest-room-sky" x1="96" y1="74" x2="96" y2="170" gradientUnits="userSpaceOnUse"><stop stop-color="#B5DDE7"/><stop offset="1" stop-color="#EAF7F7"/></linearGradient>
 <linearGradient id="guest-room-headboard" x1="144" y1="144" x2="336" y2="213" gradientUnits="userSpaceOnUse"><stop stop-color="#CFA588"/><stop offset="1" stop-color="#A8795C"/></linearGradient>
 <linearGradient id="guest-room-sheet" x1="240" y1="174" x2="240" y2="280" gradientUnits="userSpaceOnUse"><stop stop-color="#FFFFFF"/><stop offset="1" stop-color="#E3E7E7"/></linearGradient>
 <linearGradient id="guest-room-duvet" x1="240" y1="212" x2="240" y2="278" gradientUnits="userSpaceOnUse"><stop stop-color="#76B8C5"/><stop offset=".54" stop-color="#4F97AB"/><stop offset="1" stop-color="#2D7188"/></linearGradient>
 <linearGradient id="guest-room-curtain" x1="55" y1="67" x2="80" y2="185" gradientUnits="userSpaceOnUse"><stop stop-color="#FDFBF8"/><stop offset="1" stop-color="#D9D1C8"/></linearGradient>
 <radialGradient id="guest-room-lamp" cx="0" cy="0" r="1" gradientTransform="translate(368 143) scale(52 50)" gradientUnits="userSpaceOnUse"><stop stop-color="#FFD797" stop-opacity=".45"/><stop offset="1" stop-color="#FFD797" stop-opacity="0"/></radialGradient>
 <clipPath id="guest-room-frame"><rect x="18" y="24" width="444" height="290" rx="28"/></clipPath>
 <clipPath id="guest-room-window"><rect x="58" y="78" width="84" height="100" rx="5"/></clipPath>
</defs>
<ellipse cx="240" cy="318" rx="196" ry="8" fill="#254D61" opacity=".08"/>
<g clip-path="url(#guest-room-frame)">
 <rect x="18" y="24" width="444" height="290" fill="url(#guest-room-wall)"/>
 <path d="M18 24 42 43v174L18 314Z" fill="#E8D9CA"/><path d="m462 24-24 19v174l24 97Z" fill="#DFCCBA"/>
 <path d="M42 217h396l24 97H18Z" fill="url(#guest-room-floor)"/>
 <path d="M42 43h396M42 217h396" stroke="#D4C3B1" stroke-width="2"/>
 <g stroke="#B89375" stroke-width="1" opacity=".35"><path d="m78 217-13 97m55-97-8 97m58-97-5 97m58-97-1 97m57-97 4 97m58-97 9 97m48-97 15 97M25 280h430M34 246h412"/></g>
 <path d="M80 270c0-6 7-9 13-9h294c8 0 13 3 16 9l13 27c3 7-3 10-11 10H74c-8 0-12-4-9-10Z" fill="#D3E6E4"/>
 <path d="M92 275h295M84 284h313M77 294h327" stroke="#A6CAC8" stroke-width="2" opacity=".6"/>
 <rect x="51" y="70" width="98" height="116" rx="8" fill="#FFFFFF"/>
 <g clip-path="url(#guest-room-window)"><rect x="58" y="78" width="84" height="100" fill="url(#guest-room-sky)"/><circle cx="121" cy="101" r="9" fill="#FAE1A5"/><path d="M50 160q25-33 45-9 21-39 57-12v44H50Z" fill="#B7D3C7"/><path d="M53 175q23-16 43-8 20-19 51-11v28H53Z" fill="#8DB5AE"/></g>
 <path d="M100 77v102m-43-48h87" stroke="#FBFDFC" stroke-width="5"/>
 <path d="M50 71c7 10 14 27 10 50l-7 61h23l5-107Z" fill="url(#guest-room-curtain)"/><path d="M150 71c-7 10-14 27-10 50l7 61h-23l-5-107Z" fill="url(#guest-room-curtain)"/>
 <path d="m57 82 6 89m12-83-4 82m72-88-6 89m-12-83 4 82" stroke="#C7BEB3" stroke-width="1.4" opacity=".5" stroke-linecap="round"/>
 <rect x="49" y="65" width="103" height="5" rx="2.5" fill="#B9A28C"/>
 <rect x="216" y="66" width="74" height="54" rx="7" fill="#C6AA91"/>
 <rect x="221" y="71" width="64" height="44" rx="4" fill="#F7F2E9"/><circle cx="266" cy="84" r="6" fill="#EBCF96"/><path d="m224 112 18-21 12 12 10-9 17 18Z" fill="#A7C2B9"/>
 <circle cx="368" cy="144" r="52" fill="url(#guest-room-lamp)"/>
 <path d="M143 158c0-11 7-18 18-18h158c11 0 18 7 18 18v67H143Z" fill="url(#guest-room-headboard)"/>
 <path d="M155 157q85-12 170 0m-155-2v51m25-54v54m25-55v55m25-55v55m25-54v54m25-51v51m25-49v49" stroke="#E2BA9A" stroke-width="2" opacity=".5"/>
 <ellipse cx="240" cy="281" rx="132" ry="17" fill="#6F7469" opacity=".12"/>
 <path d="M126 261h228v23c0 8-6 13-15 13H141c-9 0-15-5-15-13Z" fill="#A97958"/>
 <path d="M143 285v15m194-15v15" stroke="#855C43" stroke-width="7" stroke-linecap="round"/>
 <path d="M156 180q84-16 168 0l35 79c5 12-1 20-13 21H134c-12-1-18-9-13-21Z" fill="#C6D2D1"/>
 <path d="M155 175q85-15 170 0l31 79c4 11-2 16-12 17H136c-10-1-16-6-12-17Z" fill="url(#guest-room-sheet)"/>
 <path d="M166 183q29-8 63-3c8 2 10 7 7 13l-4 9q-28 7-65 1c-7-2-10-6-6-12Z" fill="#CAD6D8" opacity=".42"/>
 <path d="M172 178q24-5 51-2c7 1 10 6 7 11l-5 11q-24 6-52 1c-7-1-10-5-7-11Z" fill="#FFFFFF"/>
 <path d="M249 182q30-8 61-2c8 2 11 7 14 14l2 8q-31 6-65 1c-7-2-13-6-13-12Z" fill="#CAD6D8" opacity=".42"/>
 <path d="M251 177q24-5 50-1c7 1 12 6 14 13l2 8q-28 6-58 1c-7-1-11-6-10-12Z" fill="#FFFFFF"/>
 <path d="M177 184q22-4 43 0m39 0q20-4 40 0" stroke="#E6EEED" stroke-width="2" stroke-linecap="round"/>
 <path d="M141 217q99-10 198 0l17 38c5 13-2 20-14 21H138c-12-1-20-8-15-21Z" fill="url(#guest-room-duvet)"/>
 <path d="M141 217q99-10 198 0l4 11q-103-13-207 0Z" fill="#A6D1D8"/>
 <path d="m137 239-4 18q-2 7 4 8m35-33-2 34m143-34 3 34m23-26 6 18" stroke="#B5DBDE" stroke-width="2" opacity=".52" stroke-linecap="round"/>
 <path d="M148 272h184" stroke="#256278" stroke-width="2" opacity=".5" stroke-linecap="round"/>
 <path d="M81 194h49v39c0 4-3 6-6 6H87c-3 0-6-2-6-6Z" fill="#BC8D68"/><rect x="76" y="189" width="59" height="10" rx="4" fill="#D6B391"/>
 <path d="M85 211h41m-20 2v6" stroke="#9D704E" stroke-width="2" stroke-linecap="round"/>
 <path d="M105 171v17" stroke="#9D8B70" stroke-width="4"/><ellipse cx="105" cy="187" rx="13" ry="3" fill="#A5947B"/>
 <path d="M89 143q16-5 32 0l7 23q-23 5-46 0Z" fill="#F9E3B7"/><path d="M90 144q15-4 30 0" stroke="#EBCF98" stroke-width="2"/>
 <path d="M350 194h49v39c0 4-3 6-6 6h-37c-3 0-6-2-6-6Z" fill="#BC8D68"/><rect x="345" y="189" width="59" height="10" rx="4" fill="#D6B391"/>
 <path d="M354 211h41m-20 2v6" stroke="#9D704E" stroke-width="2" stroke-linecap="round"/>
 <path d="M375 171v17" stroke="#9D8B70" stroke-width="4"/><ellipse cx="375" cy="187" rx="13" ry="3" fill="#A5947B"/>
 <path d="M359 143q16-5 32 0l7 23q-23 5-46 0Z" fill="#F9E3B7"/><path d="M360 144q15-4 30 0" stroke="#EBCF98" stroke-width="2"/>
 <path d="M418 239q13-23 14-46m-2 27q-24-15-15-23 17-2 15 23m1-14q23-16 18-25-18 1-18 25m-2 29q-27-12-24-24 21-2 24 24" stroke="#659789" stroke-width="3" stroke-linecap="round" fill="#8DB5A4"/>
 <path d="M412 236h32l-5 31c-1 4-4 6-8 6h-6c-4 0-7-2-8-6Z" fill="#E1AD7E"/><ellipse cx="428" cy="236" rx="16" ry="4" fill="#C58A60"/>
</g>
</svg>`;

export const guestRoomWelcomeAsset: SvgAssetSource = {
  xml,
  width: 480,
  height: 330,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
