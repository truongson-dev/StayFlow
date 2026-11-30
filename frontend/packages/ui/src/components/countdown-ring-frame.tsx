import type { ReactNode } from 'react';
import { YStack } from 'tamagui';
import type { CountdownRingProps } from './countdown-ring.types';
import { Text } from './typography';

/**
 * The remaining time and its caption stacked over the ring. Both platforms share this frame and bring only the
 * figure: the text block is a second child of the same column, pulled back over the figure by `marginTop = -size`
 * and centred inside it. That keeps the overlap in normal flow, with no `position: absolute`; CSS grid stacking
 * (web) has no React Native counterpart, and a single technique keeps the two renderers identical.
 */
export function CountdownRingFrame({
  size,
  figure,
  remaining,
  label,
  accessibleLabel,
}: Omit<Required<CountdownRingProps>, 'progress'> & { figure: ReactNode }) {
  return (
    <YStack
      width={size}
      height={size}
      flexShrink={0}
      alignSelf="center"
      role="timer"
      aria-label={accessibleLabel}
      accessible
    >
      <YStack width={size} height={size} aria-hidden importantForAccessibility="no-hide-descendants">
        {figure}
      </YStack>
      <YStack
        width={size}
        height={size}
        marginTop={-size}
        alignItems="center"
        justifyContent="center"
        gap={2}
        pointerEvents="none"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
      >
        {/* The display token carries a line height above its font size, so no parent can clip the numerals. */}
        <Text variant="display" color="$actionTextThemed" fontVariant={['tabular-nums']}>
          {remaining}
        </Text>
        <Text variant="caption" color="$muted">
          {label}
        </Text>
      </YStack>
    </YStack>
  );
}
