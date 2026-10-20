import { XStack, YStack } from 'tamagui';
import { ChoiceField } from './choice-field.web';
import type { GroupPaymentOption } from './group-payment-picker';
import { Text } from './typography';

/**
 * The desk's choice of how a group pays: one labelled dropdown, nothing chosen until `value` holds one, and the
 * chosen way's sentence under it. Callers own the copy and its validation under `name`. With `lockedHint` the
 * choice is no longer open: only the chosen way shows, as read-only text, with the hint saying how it can still change.
 */
export function GroupPaymentSelect<Value extends string>({
  name,
  label,
  placeholder,
  options,
  value,
  onValueChange,
  lockedHint,
  disabled = false,
}: {
  name: string;
  label: string;
  placeholder: string;
  options: readonly GroupPaymentOption<Value>[];
  value: Value | null;
  onValueChange: (value: Value) => void;
  lockedHint?: string;
  disabled?: boolean;
}) {
  const chosen = options.find((option) => option.value === value);
  if (lockedHint !== undefined) {
    return (
      <YStack gap="$sm">
        <Text fontWeight="600">{label}</Text>
        {chosen && (
          <XStack padding={12} borderRadius={12} borderWidth={1} borderColor="$borderColor" backgroundColor="$subtle">
            <YStack flex={1} minWidth={0} gap={2}>
              <Text fontWeight="700" fontSize={14} lineHeight={20}>
                {chosen.title}
              </Text>
              <Text muted fontSize={12} lineHeight={16}>
                {chosen.description}
              </Text>
            </YStack>
          </XStack>
        )}
        <Text muted fontSize={12} lineHeight={16}>
          {lockedHint}
        </Text>
      </YStack>
    );
  }
  return (
    <ChoiceField<Value | ''>
      name={name}
      label={label}
      placeholder={placeholder}
      value={value ?? ''}
      options={options.map((option) => ({
        value: option.value,
        label: option.title,
        description: option.description,
      }))}
      hint={chosen?.description}
      searchable={false}
      disabled={disabled}
      onValueChange={(picked) => {
        const option = options.find((item) => item.value === picked);
        if (option) onValueChange(option.value);
      }}
    />
  );
}
