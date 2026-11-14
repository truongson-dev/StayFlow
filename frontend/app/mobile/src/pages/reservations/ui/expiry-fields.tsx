import { Field, FormSection, Input, Stack, Text, XStack } from '@di/ui';
import { useMobileText } from '../../../shared/lib';

export function ExpiryFields({
  date,
  time,
  disabled,
  onDate,
  onTime,
  timeZone,
}: {
  date: string;
  time: string;
  disabled: boolean;
  onDate: (value: string) => void;
  onTime: (value: string) => void;
  timeZone: string;
}) {
  const { t } = useMobileText();
  return (
    <FormSection title={t('Thời điểm kết thúc lưu trú')}>
      <XStack gap={10} flexWrap="wrap">
        <Stack flex={2} minWidth={160} gap={6}>
          {/* In a form, a missing or past end shows here, under the date. */}
          <Field name="expiresAt" label={t('Ngày (DD/MM/YYYY)')}>
            {({ id, ref, invalid }) => (
              <Input
                ref={ref as never}
                id={id}
                aria-invalid={invalid}
                appearance="desktop"
                accessibilityLabel={t('Ngày kết thúc, ngày tháng năm')}
                placeholder="DD/MM/YYYY"
                value={date}
                onChangeText={onDate}
                disabled={disabled}
                maxLength={10}
                autoCorrect={false}
              />
            )}
          </Field>
        </Stack>
        <Stack flex={1} minWidth={96} gap={6}>
          <Field label={t('Giờ (HH:mm)')}>
            {({ id }) => (
              <Input
                id={id}
                appearance="desktop"
                accessibilityLabel={t('Giờ kết thúc, giờ phút')}
                placeholder="HH:mm"
                value={time}
                onChangeText={onTime}
                disabled={disabled}
                maxLength={5}
                autoCorrect={false}
              />
            )}
          </Field>
        </Stack>
      </XStack>
      <Text variant="caption" color="$muted">
        {t('Theo múi giờ khách sạn: {0}', timeZone)}
      </Text>
    </FormSection>
  );
}
