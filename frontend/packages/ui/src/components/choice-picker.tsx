import type { ChoicePickerProps } from './choice-picker.types';
import { RadioChoiceGroup } from './radio-choice-group';
import { SelectField } from './select-field';

/** Up to this many options are shown as radios; more than this, as a dropdown. */
export const radioChoiceLimit = 4;

/**
 * Choosing one of a few options in a form or a setting: round radios for up to four options, the shared dropdown
 * (`SelectField`, web and native) for more, picked by the real number of options at render. The caller owns the value;
 * nothing is chosen while it is `''`. A press on the chosen radio is reported too, as any other radio press.
 */
export function ChoicePicker<T extends string>({
  label,
  value,
  options,
  disabled = false,
  placeholder,
  onValueChange,
}: ChoicePickerProps<T>) {
  if (options.length > radioChoiceLimit)
    return (
      <SelectField
        accessibilityLabel={label}
        disabled={disabled}
        value={value}
        options={[...(value === '' ? [{ value, label: placeholder ?? label }] : []), ...options]}
        onValueChange={(next) => {
          const option = options.find((item) => item.value === next);
          if (option) onValueChange(option.value);
        }}
      />
    );
  return (
    <RadioChoiceGroup label={label} value={value} options={options} disabled={disabled} onValueChange={onValueChange} />
  );
}
