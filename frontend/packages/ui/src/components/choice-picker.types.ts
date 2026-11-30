export interface ChoicePickerProps<T extends string> {
  /** Names the group (radios) or the dropdown. */
  label: string;
  /** The chosen option, or `''` while nothing is chosen: no option is chosen for the caller. */
  value: T | '';
  options: readonly { value: T; label: string }[];
  disabled?: boolean;
  /** The dropdown's text while nothing is chosen; defaults to `label`. Radios need none. */
  placeholder?: string;
  onValueChange: (value: T) => void;
}
