import { forwardRef, type ComponentRef } from 'react';

import { useUiLocale } from '../i18n';
import { groupMoneyDraft } from '../lib/money-draft';
import { InputField, type InputFieldProps } from './input-field';
import { Text } from './typography';

export type MoneyInputProps = Omit<InputFieldProps, 'value' | 'onChangeText' | 'inputMode' | 'endAdornment'> & {
  /** The grouped text, e.g. `3.056.400`; `parseMoney` reads it back to an integer. */
  value: string;
  onChangeText: (text: string) => void;
  /** BCP 47 locale whose grouping separator the amount is written with; the UI language's by default. */
  locale?: string;
  /** Accepts a leading minus (an adjustment); amounts are otherwise positive. */
  signed?: boolean;
  /** The currency sign shown after the amount. */
  unit?: string;
};

/**
 * A VND amount field: digits are grouped by thousands as they are typed and the currency sign stays beside them,
 * so a cashier reads `3.056.400 ₫`, never a raw `3056400`.
 */
export const MoneyInput = forwardRef<ComponentRef<typeof InputField>, MoneyInputProps>(function MoneyInput(
  { value, onChangeText, locale, signed = false, unit = '₫', ...props },
  ref,
) {
  const uiLocale = useUiLocale();
  return (
    <InputField
      ref={ref}
      inputMode={signed ? 'text' : 'numeric'}
      value={value}
      onChangeText={(text: string) => onChangeText(groupMoneyDraft(text, locale ?? uiLocale, signed))}
      endAdornment={<Text color="$muted">{unit}</Text>}
      {...props}
    />
  );
});
