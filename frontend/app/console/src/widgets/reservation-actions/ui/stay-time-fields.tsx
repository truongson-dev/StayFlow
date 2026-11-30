import { DateField, Field, FormGrid, TimeInput } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

/**
 * Date and wall clock are always interpreted in the hotel's supplied time zone. `name` is the form field the pair
 * sets (the check-out instant): its error shows under the date.
 */
export function StayTimeFields({
  name,
  date,
  time,
  disabled,
  min,
  onDate,
  onTime,
}: {
  name?: string;
  date: string;
  time: string;
  disabled?: boolean;
  min?: string;
  onDate: (value: string) => void;
  onTime: (value: string) => void;
}) {
  const { t } = useConsoleText();
  return (
    <FormGrid columns={2} gap={16}>
      <DateField
        label={t('Ngày trả phòng')}
        name={name}
        required
        value={date || null}
        min={min}
        disabled={disabled}
        onValueChange={onDate}
      />
      <Field label={t('Giờ trả phòng')} required>
        {({ id }) => <TimeInput id={id} value={time} disabled={disabled} onValueChange={onTime} />}
      </Field>
    </FormGrid>
  );
}
