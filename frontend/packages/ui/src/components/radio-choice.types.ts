export interface RadioChoiceProps {
  selected: boolean;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  /** Web only: the roving tab stop of a group, `0` for the one radio Tab reaches and `-1` for the others. */
  tabIndex?: 0 | -1;
}
