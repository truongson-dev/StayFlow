import { YStack } from 'tamagui';
import { Check } from '../icons';

/** Decorative success indicator; the caller supplies the accompanying status text. */
export function SuccessMark({ compact = false, solid = false }: { compact?: boolean; solid?: boolean }) {
  return (
    <YStack
      flexShrink={0}
      aria-hidden
      width={compact ? 40 : 64}
      height={compact ? 40 : 64}
      borderRadius="$circle"
      backgroundColor="$operationsSuccessSurfaceThemed"
      alignItems="center"
      justifyContent="center"
    >
      <YStack
        width={compact ? 40 : 48}
        height={compact ? 40 : 48}
        borderRadius="$circle"
        backgroundColor={compact && !solid ? '$operationsSuccessSurfaceThemed' : '$operationsStatusSuccessThemed'}
        alignItems="center"
        justifyContent="center"
      >
        <Check size={compact ? 24 : 28} color={compact && !solid ? '$primary' : '$surfaceWhiteLiteral'} />
      </YStack>
    </YStack>
  );
}
