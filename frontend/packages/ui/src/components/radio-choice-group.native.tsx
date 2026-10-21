import { XStack } from 'tamagui';
import { RadioChoice } from './radio-choice';
import type { RadioChoiceGroupProps } from './radio-choice-group.types';

/** Round radios side by side, wrapping onto the next row when the room runs out; a screen reader reads one radio group. */
export function RadioChoiceGroup<T extends string>({
  label,
  value,
  options,
  disabled = false,
  onValueChange,
}: RadioChoiceGroupProps<T>) {
  return (
    <XStack accessibilityRole="radiogroup" accessibilityLabel={label} columnGap={20} rowGap={4} flexWrap="wrap">
      {options.map((option) => (
        <RadioChoice
          key={option.value}
          selected={option.value === value}
          label={option.label}
          disabled={disabled}
          onSelect={() => onValueChange(option.value)}
        />
      ))}
    </XStack>
  );
}
