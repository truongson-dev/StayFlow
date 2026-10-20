import { XStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { ChevronLeft, ChevronRight } from '../icons';

/** Compact presentation only; the caller owns pagination and translated labels. */
export function SoftPagination({
  previousLabel,
  nextLabel,
  pageLabel,
  previousDisabled,
  nextDisabled,
  onPrevious,
  onNext,
  compact = false,
  presentation = 'text',
}: {
  previousLabel: string;
  nextLabel: string;
  pageLabel?: string;
  compact?: boolean;
  presentation?: 'text' | 'icons';
  previousDisabled: boolean;
  nextDisabled: boolean;
  onPrevious(): void;
  onNext(): void;
}) {
  const icons = presentation === 'icons';
  return (
    <XStack
      gap={8}
      {...(icons ? { flexShrink: 0 } : {})}
      flexWrap={icons ? 'nowrap' : 'wrap'}
      alignItems="center"
      justifyContent={icons ? 'center' : compact ? 'flex-end' : 'space-between'}
    >
      <Button
        intent="ghost"
        iconOnly={icons}
        compactIcon={icons}
        disabled={previousDisabled}
        aria-label={previousLabel}
        onPress={onPrevious}
      >
        <ChevronLeft color="$actionTextThemed" />
        {!icons && previousLabel}
      </Button>
      {pageLabel && (
        <Text
          fontSize={12}
          lineHeight={16}
          color="$operationsTextMutedThemed"
          {...(icons
            ? {
                minWidth: 56,
                textAlign: 'center' as const,
                role: 'status' as const,
                'aria-live': 'polite' as const,
                'aria-atomic': true,
              }
            : {})}
        >
          {pageLabel}
        </Text>
      )}
      <Button
        intent="ghost"
        iconOnly={icons}
        compactIcon={icons}
        disabled={nextDisabled}
        aria-label={nextLabel}
        onPress={onNext}
      >
        {!icons && nextLabel}
        <ChevronRight color="$actionTextThemed" />
      </Button>
    </XStack>
  );
}
