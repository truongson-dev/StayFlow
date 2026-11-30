import type { ReactNode } from 'react';
import { XStack, YStack } from 'tamagui';
import { Info, TriangleAlert } from '../icons';
import { Text } from './typography';

/** A soft tinted note with an info mark, for a reminder that sits beside a decision rather than blocking it; `title` is its short headline. */
export function InfoCallout({
  title,
  children,
  tone = 'info',
}: {
  title?: string;
  children: ReactNode;
  tone?: 'info' | 'warning';
}) {
  const warning = tone === 'warning';
  return (
    <XStack
      gap={10}
      alignItems="flex-start"
      paddingHorizontal={16}
      paddingVertical={14}
      borderRadius="$field"
      backgroundColor={warning ? '$operationsWarningSurfaceThemed' : '$operationsInfoSurfaceThemed'}
    >
      {warning ? (
        <TriangleAlert size={18} color="$operationsWarningTextThemed" />
      ) : (
        <Info size={18} color="$actionTextThemed" />
      )}
      <YStack flex={1} minWidth={0} gap={2}>
        {title && (
          <Text variant="label" fontWeight="700" color={warning ? '$operationsWarningTextThemed' : '$actionTextThemed'}>
            {title}
          </Text>
        )}
        <Text variant="caption" color={warning ? '$operationsWarningTextThemed' : '$muted'}>
          {children}
        </Text>
      </YStack>
    </XStack>
  );
}
