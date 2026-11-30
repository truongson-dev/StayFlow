import { useState, type ReactNode } from 'react';
import { XStack, YStack } from 'tamagui';
import { Text } from './typography';
import { Input, type InputProps } from './input';

/** Presentation only; callers supply authorized sender labels and message actions. */
export function CompactChatAvatar({ name, size = 34 }: { name: string; size?: number }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .filter((_, i, parts) => i === 0 || i === parts.length - 1)
    .map((part) => part.charAt(0))
    .join('');
  return (
    <YStack
      width={size}
      height={size}
      borderRadius={size / 2}
      backgroundColor="$mobileMessageOwnSurface"
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      aria-hidden
    >
      <Text fontSize={12} fontWeight="700" color="$primary">
        {initials}
      </Text>
    </YStack>
  );
}

export function CompactChatMessage({
  own,
  sender,
  time,
  children,
}: {
  own: boolean;
  sender: string;
  time: string;
  children: ReactNode;
}) {
  return (
    <XStack gap={10} alignItems="flex-start">
      {!own && <CompactChatAvatar name={sender} />}
      <YStack flex={1} minWidth={0} gap={4} alignItems={own ? 'flex-end' : 'flex-start'}>
        <XStack gap={10} alignItems="center" flexWrap="wrap">
          <Text fontSize={12} lineHeight={18} fontWeight="600" color="$mobileMessageMeta">
            {sender}
          </Text>
          <Text fontSize={11} lineHeight={18} color="$mobileMessageMeta">
            {time}
          </Text>
        </XStack>
        {children}
      </YStack>
    </XStack>
  );
}

export function CompactChatBubble({ own, children }: { own: boolean; children: ReactNode }) {
  return (
    <YStack
      minHeight={36}
      paddingHorizontal={12}
      paddingVertical={8}
      borderRadius={14}
      backgroundColor={own ? '$mobileMessageOwnSurface' : '$mobileMessageBubbleSurface'}
      justifyContent="center"
      gap={4}
    >
      {children}
    </YStack>
  );
}

export function CompactChatDate({ label, plain = false }: { label: string; plain?: boolean }) {
  return (
    <XStack alignItems="center" gap={12} paddingVertical={4}>
      <YStack flex={1} height={1} backgroundColor="$borderColor" />
      <YStack
        minWidth={plain ? 0 : 100}
        minHeight={25}
        paddingHorizontal={plain ? 0 : 12}
        borderRadius={999}
        backgroundColor={plain ? 'transparent' : '$mobileMessageDateSurface'}
        justifyContent="center"
      >
        <Text fontSize={12} lineHeight={18} color="$mobileMessageDateText" textAlign="center">
          {label}
        </Text>
      </YStack>
      <YStack flex={1} height={1} backgroundColor="$borderColor" />
    </XStack>
  );
}

export function MobileChatInput(props: InputProps) {
  const [height, setHeight] = useState(40);
  return (
    <Input
      {...props}
      multiline
      height={props.value ? height : 40}
      minHeight={40}
      maxHeight={120}
      paddingVertical={8}
      paddingHorizontal={12}
      fontSize={14}
      lineHeight={20}
      borderWidth={0}
      borderRadius={20}
      backgroundColor="$operationsFieldSurfaceThemed"
      onContentSizeChange={(event) => {
        setHeight(Math.max(40, Math.min(120, event.nativeEvent.contentSize.height)));
        props.onContentSizeChange?.(event);
      }}
    />
  );
}
