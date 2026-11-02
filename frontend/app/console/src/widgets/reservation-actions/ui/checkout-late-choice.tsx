import { ChoicePicker, FieldGroup } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

/** The desk's decision on a late check-out surcharge: "Tính phụ thu" charges it, "Miễn phụ thu" waives it. */
export type LateChoice = '' | 'apply' | 'skip';

/** The decision as two radios, like the fee choice above it, named `lateChoice` so a missing answer lands here. */
export function CheckoutLateChoice({
  value,
  disabled,
  onChange,
}: {
  value: LateChoice;
  disabled: boolean;
  onChange: (value: 'apply' | 'skip') => void;
}) {
  const { t } = useConsoleText();
  return (
    <FieldGroup name="lateChoice" label={t('Phụ thu trả muộn')}>
      <ChoicePicker
        label={t('Phụ thu trả muộn')}
        value={value}
        disabled={disabled}
        options={[
          { value: 'apply', label: t('Tính phụ thu') },
          { value: 'skip', label: t('Miễn phụ thu') },
        ]}
        onValueChange={onChange}
      />
    </FieldGroup>
  );
}
