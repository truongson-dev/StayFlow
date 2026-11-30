import { YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';

export interface GroupPaymentOption<Value extends string> {
  value: Value;
  /** The way of paying, also the radio's accessible name. */
  title: string;
  /** Who pays what, in one plain sentence. */
  description: string;
}

const ring = 24;

/**
 * The ways a group can pay on the guest's phone, one radio card each, nothing chosen until `value` holds one.
 * Callers own the copy, value and its validation; a surrounding `FieldGroup` shows the error.
 */
export function GroupPaymentPicker<Value extends string>({
  label,
  options,
  value,
  onValueChange,
  disabled = false,
}: {
  label: string;
  options: readonly GroupPaymentOption<Value>[];
  value: Value | null;
  onValueChange: (value: Value) => void;
  disabled?: boolean;
}) {
  return (
    <YStack role="radiogroup" aria-label={label} gap={12}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Button
            key={option.value}
            role="radio"
            intent="ghost"
            aria-checked={selected}
            aria-label={option.title}
            aria-description={option.description}
            disabled={disabled}
            flexDirection="row"
            alignItems="flex-start"
            justifyContent="flex-start"
            height="auto"
            minHeight={96}
            padding={16}
            gap={12}
            borderWidth={1}
            borderColor={selected ? '$primary' : '$borderColor'}
            backgroundColor={selected ? '$subtle' : '$background'}
            borderRadius={12}
            onPress={() => onValueChange(option.value)}
          >
            <YStack flex={1} minWidth={0} gap={4}>
              <Text fontWeight="700" textAlign="left" fontSize={18} lineHeight={24}>
                {option.title}
              </Text>
              <Text muted textAlign="left" fontSize={15} lineHeight={21}>
                {option.description}
              </Text>
            </YStack>
            <YStack
              width={ring}
              height={ring}
              marginTop={2}
              flexShrink={0}
              borderRadius={ring / 2}
              borderWidth={2}
              borderColor={selected ? '$primary' : '$borderColor'}
              alignItems="center"
              justifyContent="center"
            >
              {selected && (
                <YStack
                  width={ring - 10}
                  height={ring - 10}
                  borderRadius={(ring - 10) / 2}
                  backgroundColor="$primary"
                />
              )}
            </YStack>
          </Button>
        );
      })}
    </YStack>
  );
}
