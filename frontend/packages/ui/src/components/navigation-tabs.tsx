import type { ComponentType } from 'react';
import { XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import type { IconProps } from '../icons';

/** Full-width underline navigation. Callers own destinations and panel content. */
export function NavigationTabs<T extends string>({
  label,
  value,
  options,
  disabled = false,
  compact = false,
  onValueChange,
}: {
  label: string;
  value: T;
  disabled?: boolean;
  compact?: boolean;
  options: readonly { value: T; label: string; icon?: ComponentType<IconProps> }[];
  onValueChange: (value: T) => void;
}) {
  return (
    <XStack role="group" aria-label={label} borderBottomWidth={1} borderColor="$borderColor">
      {options.map(({ value: option, label: title, icon: Icon }) => (
        <Button
          key={option}
          intent="ghost"
          // Tabs share the spare width equally on top of their own: a longer label ("Requests (12)") gets the room it
          // needs and stays clear of the screen edge instead of crowding it in an equal third (R7-pwa-04).
          flexGrow={1}
          flexShrink={1}
          flexBasis="auto"
          minWidth={0}
          height="auto"
          minHeight={compact ? 32 : 56}
          $compact={{ minHeight: 44 }}
          $touch={{ minHeight: 44 }}
          padding={0}
          borderRadius={0}
          flexDirection="column"
          gap={0}
          disabled={disabled}
          aria-pressed={option === value}
          onPress={() => onValueChange(option)}
        >
          <XStack
            flex={1}
            alignItems="center"
            justifyContent="center"
            gap="$sm"
            paddingVertical={compact ? 4 : '$lg'}
            paddingHorizontal="$sm"
          >
            {Icon && <Icon size={20} color={option === value ? '$actionTextThemed' : '$muted'} />}
            <Text variant="button" color={option === value ? '$actionTextThemed' : '$muted'}>
              {title}
            </Text>
          </XStack>
          <YStack width="100%" height={2} backgroundColor={option === value ? '$primary' : 'transparent'} aria-hidden />
        </Button>
      ))}
    </XStack>
  );
}
