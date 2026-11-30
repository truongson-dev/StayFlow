import type { ReactNode } from 'react';
import { XStack, YStack, type YStackProps } from 'tamagui';
import { Text } from './typography';

/** Presentation only: no sender identity or delivery-state inference. */
export function MessageBubble({
  own,
  sender,
  time,
  children,
  backgroundColor,
  compact = false,
  presentation = 'default',
  media = false,
}: {
  backgroundColor?: YStackProps['backgroundColor'];
  own: boolean;
  sender: string;
  time: string;
  children: ReactNode;
  /** Compact reading preview; callers retain full message/media disclosure and available page space. */
  compact?: boolean;
  presentation?: 'default' | 'guest';
  /** Media-first guest messages avoid a second padded surface. */
  media?: boolean;
}) {
  const guest = presentation === 'guest';
  return (
    <XStack
      gap={compact ? 6 : '$sm'}
      alignItems="flex-start"
      alignSelf={own ? 'flex-end' : 'flex-start'}
      maxWidth={guest ? '90%' : compact ? '88%' : '95%'}
      minWidth={0}
    >
      {!own && !guest && (
        <YStack
          width={compact ? 24 : 32}
          height={compact ? 24 : 32}
          borderRadius={compact ? '$radius.circle' : '$circle'}
          backgroundColor="$subtle"
          alignItems="center"
          justifyContent="center"
          flexShrink={0}
          aria-hidden
        >
          <Text variant="caption" color={compact ? '$actionTextThemed' : '$primary'} fontWeight="600">
            {sender
              .trim()
              .split(/\s+/)
              .slice(-2)
              .map((part) => part[0])
              .join('')
              .toUpperCase()}
          </Text>
        </YStack>
      )}
      <YStack gap={guest ? 4 : '$xs'} flexShrink={1} minWidth={0}>
        <Text
          variant="caption"
          muted
          textAlign={own ? 'right' : 'left'}
          {...(compact ? { fontSize: 12, lineHeight: 16, numberOfLines: 1 } : {})}
        >
          {sender}
        </Text>
        <YStack
          backgroundColor={
            backgroundColor ??
            (compact ? (own ? '$operationsInfoSurfaceThemed' : '$background') : own ? '$subtle' : '$backgroundHover')
          }
          {...(compact && !own
            ? {
                shadowColor: '$primary',
                shadowOpacity: 0.08,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 2 },
                elevation: 1,
              }
            : {})}
          borderRadius="$radius.surface"
          borderBottomRightRadius={guest && own ? 6 : undefined}
          borderBottomLeftRadius={guest && !own ? 6 : undefined}
          padding={guest && media ? 4 : guest ? 10 : compact ? 8 : '$md'}
          gap={compact ? 4 : '$sm'}
          minWidth={0}
        >
          {children}
          {!guest && (
            <Text
              variant="caption"
              muted
              {...(compact ? { fontSize: 12, lineHeight: 16, textAlign: own ? 'right' : 'left' } : {})}
            >
              {time}
            </Text>
          )}
        </YStack>
        {guest && (
          <Text variant="caption" muted fontSize={11} lineHeight={14} textAlign={own ? 'right' : 'left'}>
            {time}
          </Text>
        )}
      </YStack>
    </XStack>
  );
}
