import { Field } from './form-controls';
import { SelectPopover, type SelectPopoverProps } from './select-popover.web';

export type ChoiceFieldProps<Value extends string = string> = Omit<
  SelectPopoverProps<Value>,
  'id' | 'appearance' | 'accessibilityLabel' | 'describedBy' | 'required'
> & {
  label: string;
  /** Registers the trigger in the surrounding `FormScope` for submit-time focus. */
  name?: string;
  required?: boolean;
  hint?: string;
  error?: string;
};

/**
 * A labelled choice for Console forms: the shared `FieldLabel` above the popover select (44 px, white, primary
 * focus ring), the label naming the combobox. Forms use it instead of a native select or a hand-rolled label.
 */
export function ChoiceField<Value extends string>({
  label,
  name,
  required,
  hint,
  error,
  ...select
}: ChoiceFieldProps<Value>) {
  return (
    <Field label={label} name={name} required={required} hint={hint} error={error}>
      {(control) => (
        <SelectPopover
          id={control.id}
          accessibilityLabel={label}
          {...select}
          invalid={control.invalid || select.invalid}
          required={control.required}
          describedBy={control.describedBy}
        />
      )}
    </Field>
  );
}
