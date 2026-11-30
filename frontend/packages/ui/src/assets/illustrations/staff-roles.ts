import type { SvgAssetSource } from '../types';

/** Presentation variants for the Mobile greeting; the app maps role codes onto them. */
export type StaffRoleIllustration = 'owner' | 'manager' | 'housekeeper' | 'accountant' | 'storekeeper' | 'staff';

// Brand teal/navy carry each uniform; skin and hair stay one neutral pair so no role implies a gender.
const ink = '#0B174C';
const teal = '#186E88';
const tealDark = '#12566B';
const pale = '#EDF6F8';
const skin = '#F2C4A0';
const skinShade = '#E3A982';
const hair = '#2B2F3A';

const shoulders = 'M8 66C8 51 19 45 32 45C45 45 56 51 56 66Z';
const face = `
    <rect x="28" y="36" width="8" height="11" rx="3" fill="${skinShade}"/>
    <circle cx="21" cy="28" r="2.6" fill="${skinShade}"/>
    <circle cx="43" cy="28" r="2.6" fill="${skinShade}"/>
    <ellipse cx="32" cy="27" rx="11" ry="12" fill="${skin}"/>`;
const shortHair = `<path d="M20.5 27C19.5 17 25 13 32 13C39 13 44.5 17 43.5 27C42 22.5 38 20.5 32 20.5C26 20.5 22 22.5 20.5 27Z" fill="${hair}"/>`;
const smile = `
    <circle cx="27.8" cy="28" r="1.3" fill="${ink}"/>
    <circle cx="36.2" cy="28" r="1.3" fill="${ink}"/>
    <path d="M28.6 32.6Q32 35.4 35.4 32.6" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" fill="none"/>`;

function avatar(id: string, outfit: string, head = '') {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none">
  <defs><clipPath id="${id}"><circle cx="32" cy="32" r="32"/></clipPath></defs>
  <g clip-path="url(#${id})">
    <rect width="64" height="64" fill="${pale}"/>${outfit}${face}${shortHair}${smile}${head}
  </g>
</svg>`;
  return {
    xml,
    width: 64,
    height: 64,
    get uri() {
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    },
  } satisfies SvgAssetSource;
}

/** Original head-and-shoulders staff characters, told apart by uniform and accessory. */
export const staffRoleIllustrations: Record<StaffRoleIllustration, SvgAssetSource> = {
  // Navy suit, white shirt and teal tie.
  owner: avatar(
    'role-owner',
    `
    <path d="${shoulders}" fill="${ink}"/>
    <path d="M26 45L32 58L38 45Z" fill="#FFFFFF"/>
    <path d="M30.6 47H33.4L34.4 56L32 59L29.6 56Z" fill="${teal}"/>
    <path d="M26 45L30 54M38 45L34 54" stroke="#3A4778" stroke-width="1.4" stroke-linecap="round"/>`,
  ),
  // Teal blazer with a lanyard and staff card.
  manager: avatar(
    'role-manager',
    `
    <path d="${shoulders}" fill="${teal}"/>
    <path d="M27 45L32 55L37 45Z" fill="#FFFFFF"/>
    <path d="M27.5 45L24 56M36.5 45L40 56" stroke="${ink}" stroke-width="1.2"/>
    <rect x="36" y="54" width="8" height="10" rx="1.5" fill="#FFFFFF" stroke="${ink}" stroke-width="1"/>
    <rect x="38" y="57" width="4" height="1.4" rx=".7" fill="${teal}"/>`,
  ),
  // Light tunic with an apron and a teal headband.
  housekeeper: avatar(
    'role-housekeeper',
    `
    <path d="${shoulders}" fill="${teal}"/>
    <path d="M24 66V54Q24 51 27 51H37Q40 51 40 54V66Z" fill="#FFFFFF"/>
    <path d="M27 51L26 46M37 51L38 46" stroke="#FFFFFF" stroke-width="1.6"/>
    <path d="M27 45Q32 50 37 45" stroke="#FFFFFF" stroke-width="2.4" fill="none"/>`,
    `
    <path d="M20.6 21.5Q32 15.5 43.4 21.5L43 25Q32 19.5 21 25Z" fill="${teal}"/>
    <circle cx="44" cy="23.5" r="2" fill="${tealDark}"/>`,
  ),
  // Navy cardigan, collared shirt and round glasses.
  accountant: avatar(
    'role-accountant',
    `
    <path d="${shoulders}" fill="${ink}"/>
    <path d="M27 45L32 66L37 45Z" fill="#FFFFFF"/>
    <path d="M27 45L29.5 49L32 46.5L34.5 49L37 45" stroke="${teal}" stroke-width="1.2" fill="#FFFFFF"/>
    <rect x="40" y="53" width="1.6" height="7" rx=".8" fill="${teal}"/>`,
    `
    <circle cx="27.8" cy="28" r="3.6" stroke="${ink}" stroke-width="1.2"/>
    <circle cx="36.2" cy="28" r="3.6" stroke="${ink}" stroke-width="1.2"/>
    <path d="M31.4 28H32.6" stroke="${ink}" stroke-width="1.2"/>`,
  ),
  // Work vest with reflective stripes and a teal cap.
  storekeeper: avatar(
    'role-storekeeper',
    `
    <path d="${shoulders}" fill="#5F7192"/>
    <path d="M17 66V52C17 49 20 47 24 46L28 47V66ZM47 66V52C47 49 44 47 40 46L36 47V66Z" fill="${teal}"/>
    <path d="M17 56H28M36 56H47" stroke="#FFFFFF" stroke-width="2"/>`,
    `
    <path d="M20.5 22Q32 10 43.5 22Z" fill="${teal}"/>
    <path d="M30 21.5H49Q48 24.5 44 24.5H30Z" fill="${tealDark}"/>`,
  ),
  // Teal polo with a name badge.
  staff: avatar(
    'role-staff',
    `
    <path d="${shoulders}" fill="${teal}"/>
    <path d="M27 45L32 51L37 45" stroke="#FFFFFF" stroke-width="2" fill="none"/>
    <rect x="37" y="53" width="9" height="4" rx="1" fill="#FFFFFF"/>`,
  ),
};
