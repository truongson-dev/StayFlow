import { useEffect, useState } from 'react';
import {
  staffRoleIllustrations as baseIllustrations,
  SvgAsset,
  YStack,
  type StaffRoleIllustration as BaseStaffRoleIllustration,
  type SvgAssetSource,
} from '@di/ui';
import { useReducedMotion } from './use-reduced-motion';

export type StaffRoleIllustration = BaseStaffRoleIllustration | 'receptionist';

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

function avatar(id: string, outfit: string, head = ''): SvgAssetSource {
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
  };
}

const receptionistIllustration = avatar(
  'role-receptionist',
  `
  <path d="${shoulders}" fill="${ink}"/>
  <path d="M27 45L32 57L37 45Z" fill="#FFFFFF"/>
  <path d="M29 45C29 48 31 50 32 50C33 50 35 48 35 45L37 47C35.5 50 33.5 52 32 52C30.5 52 28.5 50 27 47Z" fill="${teal}"/>
  <circle cx="32" cy="48" r="1.6" fill="${tealDark}"/>
  <path d="M32 49L34 56L32 58L30 56Z" fill="${teal}"/>
  <rect x="20" y="53" width="7" height="3" rx="1" fill="#FFFFFF"/>`,
  `
  <path d="M21 27C20.5 16.5 25.5 12 32 12C38.5 12 43.5 16.5 43 27" stroke="${tealDark}" stroke-width="1.3" stroke-linecap="round" fill="none"/>
  <rect x="41.5" y="24" width="3.2" height="7" rx="1.6" fill="${ink}"/>
  <path d="M43 29C43 34 39.5 35.5 36.5 34.5" stroke="${ink}" stroke-width="1" stroke-linecap="round" fill="none"/>
  <circle cx="36" cy="34.5" r="1.1" fill="${teal}"/>`,
);

export const staffRoleIllustrations: Record<StaffRoleIllustration, SvgAssetSource> = {
  ...baseIllustrations,
  receptionist: receptionistIllustration,
};

/** Decorative role character with a slow idle sway; it stays still when reduced motion is on. */
export function StaffRoleAvatar({ role, size = 60 }: { role: StaffRoleIllustration; size?: number }) {
  const reduced = useReducedMotion();
  const [raised, setRaised] = useState(false);
  useEffect(() => {
    if (reduced) return;
    setRaised(true);
    const sway = setInterval(() => setRaised((value) => !value), 2400);
    return () => clearInterval(sway);
  }, [reduced]);

  return (
    <YStack
      aria-hidden
      width={size}
      height={size}
      flexShrink={0}
      transition={reduced ? null : 'celebrationFloat'}
      animateOnly={['transform']}
      y={reduced ? 0 : raised ? -2 : 1}
      rotate={reduced ? '0deg' : raised ? '-3deg' : '2deg'}
    >
      <SvgAsset asset={staffRoleIllustrations[role]} width={size} height={size} />
    </YStack>
  );
}
