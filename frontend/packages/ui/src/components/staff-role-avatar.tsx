import { useEffect, useState } from 'react';
import { YStack } from 'tamagui';
import { staffRoleIllustrations, type StaffRoleIllustration } from '../assets/illustrations/staff-roles';
import { SvgAsset } from './svg-asset';
import { useReducedMotion } from './use-reduced-motion';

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
