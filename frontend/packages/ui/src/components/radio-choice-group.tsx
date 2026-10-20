import type { KeyboardEvent } from 'react';
import { XStack } from 'tamagui';
import { RadioChoice } from './radio-choice';
import type { RadioChoiceGroupProps } from './radio-choice-group.types';
import { radioFocusIndex } from './tab-keyboard';

/**
 * Round radios side by side, wrapping onto the next row when the room runs out. One radio group: Tab reaches the
 * chosen radio (the first while none is chosen), and the arrow keys, Home and End move focus and choose.
 */
export function RadioChoiceGroup<T extends string>({
  label,
  value,
  options,
  disabled = false,
  onValueChange,
}: RadioChoiceGroupProps<T>) {
  const stop = options.some((option) => option.value === value) ? value : options[0]?.value;
  const arrow = (event: KeyboardEvent<HTMLElement>) => {
    const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
    const from = radios.findIndex((radio) => radio.contains(event.target as Node));
    const next = radioFocusIndex(event.key, from, radios.length);
    if (next === null || disabled) return;
    event.preventDefault();
    radios[next]?.focus();
    const option = options[next];
    if (option) onValueChange(option.value);
  };
  return (
    <XStack role="radiogroup" aria-label={label} gap={20} flexWrap="wrap" onKeyDown={arrow}>
      {options.map((option) => (
        <RadioChoice
          key={option.value}
          selected={option.value === value}
          label={option.label}
          disabled={disabled}
          tabIndex={option.value === stop ? 0 : -1}
          onSelect={() => onValueChange(option.value)}
        />
      ))}
    </XStack>
  );
}
