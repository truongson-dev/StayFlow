import { XStack, YStack } from 'tamagui';
import { useUiText } from '../i18n/use-ui-text';

/** Shared loading geometry; no fabricated business data or platform dependencies. */
export function LoadingSkeleton({
  variant = 'list',
  rows = 3,
  accessibilityLabel,
}: {
  variant?: 'list' | 'detail' | 'chat';
  rows?: number;
  accessibilityLabel?: string;
}) {
  const t = useUiText();
  return (
    <YStack
      width="100%"
      gap={16}
      paddingVertical={12}
      role="progressbar"
      accessibilityLabel={accessibilityLabel ?? t('Đang tải nội dung')}
      accessibilityState={{ busy: true }}
    >
      {Array.from({ length: rows }, (_, index) => (
        <XStack
          key={index}
          gap={12}
          padding={12}
          width={variant === 'chat' ? '82%' : '100%'}
          alignSelf={variant === 'chat' && index % 2 ? 'flex-end' : 'flex-start'}
        >
          {variant === 'list' && (
            <YStack width={40} height={40} borderRadius={8} backgroundColor="$borderColor" opacity={0.5} />
          )}
          <YStack flex={1} gap={10}>
            <YStack
              width={index % 2 ? '62%' : '76%'}
              height={16}
              borderRadius={4}
              backgroundColor="$borderColor"
              opacity={0.5}
            />
            <YStack width="92%" height={12} borderRadius={4} backgroundColor="$borderColor" opacity={0.3} />
            {variant === 'detail' && (
              <YStack height={72} borderRadius={8} backgroundColor="$borderColor" opacity={0.2} />
            )}
          </YStack>
        </XStack>
      ))}
    </YStack>
  );
}
