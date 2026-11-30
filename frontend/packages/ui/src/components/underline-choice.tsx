import { isWeb, XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';

/** Navbar-style single choice; caller owns the values and labels. */
export function UnderlineChoice<T extends string>({
  label,
  value,
  options,
  disabled,
  onValueChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  disabled?: boolean;
  onValueChange: (value: T) => void;
}) {
  return (
    <XStack
      {...(isWeb ? { role: 'group', 'aria-label': label } : { accessibilityLabel: label })}
      gap="$sm"
      borderBottomWidth={1}
      borderColor="$operationsNavigationBorderThemed"
    >
      {options.map((option) => (
        <Button
          key={option.value}
          flex={1}
          minWidth={0}
          height={48}
          padding={0}
          gap={0}
          flexDirection="column"
          intent="ghost"
          borderRadius="$button"
          hoverStyle={{ backgroundColor: '$operationsTabSurfaceThemed' }}
          disabled={disabled}
          {...(isWeb
            ? { 'aria-pressed': value === option.value }
            : { accessibilityRole: 'button', accessibilityState: { selected: value === option.value } })}
          onPress={() => onValueChange(option.value)}
        >
          <XStack flex={1} alignItems="center">
            <Text
              fontSize={14}
              lineHeight={20}
              fontWeight={value === option.value ? '600' : '500'}
              color={value === option.value ? '$primary' : '$muted'}
            >
              {option.label}
            </Text>
          </XStack>
          <YStack
            width={28}
            height={3}
            flexShrink={0}
            borderRadius="$circle"
            backgroundColor={value === option.value ? '$primary' : 'transparent'}
            aria-hidden
          />
        </Button>
      ))}
    </XStack>
  );
}
