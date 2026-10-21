import type { ChoicePickerProps } from './choice-picker.types';

export type RadioChoiceGroupProps<T extends string> = Omit<ChoicePickerProps<T>, 'placeholder'>;
