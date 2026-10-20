import type { Ref } from 'react';
import type { FocusableControl } from './form-scope';

export interface SelectFieldProps<Value extends string = string> {
  id?: string;
  className?: string;
  appearance?: 'default' | 'desktop' | 'rounded';
  value: Value;
  /**
   * `group` puts adjacent options with the same value under that heading (a web `optgroup`, a heading in the native
   * list); callers keep each group's options together and translate the heading.
   */
  options: readonly { value: Value; label: string; group?: string }[];
  onValueChange: (value: Value) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** Web ID references for persistent field guidance/errors. */
  describedBy?: string;
  accessibilityLabel?: string;
  /** The focusable control (web `<select>` or popover trigger), for `FieldGroup control`; the native list has none. */
  ref?: Ref<FocusableControl>;
}
