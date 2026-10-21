import { SelectField as StandardSelectField } from './select-field';
import type { SelectFieldProps } from './select-field.types';
import { SelectPopover } from './select-popover.web';

export type DesktopSelectFieldProps<Value extends string = string> = Omit<SelectFieldProps<Value>, 'appearance'> & {
  appearance?: SelectFieldProps<Value>['appearance'] | 'popover';
};

/** Browser-only variant stays outside the native/shared entrypoint. */
export function SelectField<Value extends string>({ appearance, ...props }: DesktopSelectFieldProps<Value>) {
  return appearance === 'popover' ? (
    <SelectPopover {...props} />
  ) : (
    <StandardSelectField {...props} appearance={appearance} />
  );
}
