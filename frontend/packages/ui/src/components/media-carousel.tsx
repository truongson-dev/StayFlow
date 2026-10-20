import { useState, type ReactNode } from 'react';
import { XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { ChevronLeft, ChevronRight } from '../icons';

/** One media item at a time; fetching and fullscreen preview belong to the caller. */
export function MediaCarousel({
  items,
  previousLabel,
  nextLabel,
  pageLabel,
}: {
  items: readonly ReactNode[];
  previousLabel: string;
  nextLabel: string;
  pageLabel(index: number, count: number): string;
}) {
  const [selected, setSelected] = useState(0);
  if (!items.length) return null;
  const index = Math.min(selected, items.length - 1);
  return (
    <YStack gap={8} minWidth={0}>
      <XStack minWidth={0}>{items[index]}</XStack>
      {items.length > 1 && (
        <XStack gap={12} alignItems="center" justifyContent="center">
          <Button
            intent="ghost"
            iconOnly
            aria-label={previousLabel}
            disabled={index === 0}
            onPress={() => setSelected(index - 1)}
          >
            <ChevronLeft size={18} color="$actionTextThemed" />
          </Button>
          <Text role="status" fontSize={12} color="$operationsTextMutedThemed">
            {pageLabel(index + 1, items.length)}
          </Text>
          <Button
            intent="ghost"
            iconOnly
            aria-label={nextLabel}
            disabled={index === items.length - 1}
            onPress={() => setSelected(index + 1)}
          >
            <ChevronRight size={18} color="$actionTextThemed" />
          </Button>
        </XStack>
      )}
    </YStack>
  );
}
