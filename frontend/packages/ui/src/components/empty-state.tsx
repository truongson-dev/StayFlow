import type { ReactNode } from 'react';
import { YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { useUiText } from '../i18n/use-ui-text';

/**
 * A quiet "nothing here yet" line; an `icon` turns it into a centred illustration for a screen that would read empty.
 * With an `illustration`, `message` says what the screen is for, `hint` the first real step, and `action` offers that
 * step; leave `hint` and `action` out for a viewer who cannot take it.
 */
export function EmptyState({
  message,
  icon,
  illustration,
  title,
  hint,
  action,
}: {
  message: string;
  icon?: ReactNode;
  illustration?: ReactNode;
  title?: string;
  hint?: string;
  action?: { label: string; onPress: () => void };
}) {
  if (illustration)
    return (
      <YStack
        role="status"
        flexGrow={1}
        flexShrink={0}
        alignSelf="stretch"
        paddingVertical={40}
        paddingHorizontal={24}
        gap={12}
        alignItems="center"
        justifyContent="center"
      >
        {illustration}
        {title && (
          <Text fontSize={18} fontWeight="600" textAlign="center">
            {title}
          </Text>
        )}
        <YStack gap={2} alignItems="center">
          <Text muted fontSize={14} lineHeight={22} textAlign="center" maxWidth={320}>
            {message}
          </Text>
          {hint && (
            <Text muted fontSize={14} lineHeight={22} textAlign="center" maxWidth={320}>
              {hint}
            </Text>
          )}
        </YStack>
        {action && <Button onPress={action.onPress}>{action.label}</Button>}
      </YStack>
    );
  if (!icon)
    return (
      <YStack role="status" marginTop={16} paddingVertical={20} paddingHorizontal={12} alignItems="center">
        <Text muted fontSize={13} lineHeight={20} textAlign="center">
          {message}
        </Text>
        {action && <Button onPress={action.onPress}>{action.label}</Button>}
      </YStack>
    );
  return (
    <YStack role="status" paddingVertical={28} paddingHorizontal={24} gap={14} alignItems="center">
      <YStack
        aria-hidden
        width={64}
        height={64}
        borderRadius={32}
        backgroundColor="$operationsInfoSurfaceThemed"
        alignItems="center"
        justifyContent="center"
      >
        {icon}
      </YStack>
      <Text muted fontSize={14} lineHeight={20} textAlign="center" maxWidth={300}>
        {message}
      </Text>
      {action && <Button onPress={action.onPress}>{action.label}</Button>}
    </YStack>
  );
}

/**
 * A failed load as screen state, in place of the content that did not arrive (R7-console-02): a quiet line such as
 * "Chưa tải được sổ quỹ." and a retry button. The error detail stays in the owner's toast; this is never an error
 * block, so it carries no error colour and no request text.
 */
export function LoadFailedState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useUiText();
  return (
    <YStack role="status" alignSelf="stretch" gap={12} paddingVertical={20} paddingHorizontal={12} alignItems="center">
      <Text muted fontSize={13} lineHeight={20} textAlign="center">
        {message}
      </Text>
      <Button intent="outline" onPress={onRetry}>
        {t('Thử lại')}
      </Button>
    </YStack>
  );
}
