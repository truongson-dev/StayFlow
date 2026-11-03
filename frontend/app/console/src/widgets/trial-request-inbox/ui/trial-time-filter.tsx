import { useState } from 'react';
import { formatBusinessDate, translateFieldErrors } from '@repo/shared/lib';
import { Button, DateRangeField, Form, Text, YStack, useForm } from '@di/ui';
import { trialRangeFieldErrors } from '@repo/features/manage-trial-request';
import { DesktopOverlay, SelectField } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import type { TimeFilter } from '../model/time-filter';
const labels = {
  INHERIT: 'Theo bộ lọc chung',
  ALL: 'Tất cả',
  TODAY: 'Hôm nay',
  WEEK: '7 ngày qua',
  MONTH: 'Tháng này',
  CUSTOM: 'Khoảng ngày',
};
export function TrialTimeFilter({
  value,
  onChange,
  label,
  inherit = false,
  today,
  timeZone,
}: {
  value: TimeFilter;
  onChange(value: TimeFilter): void;
  label: string;
  inherit?: boolean;
  today: string;
  timeZone: string;
}) {
  const { t, intl, message } = useConsoleText();
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState({ start: today, end: today });
  const form = useForm({ errors: translateFieldErrors(trialRangeFieldErrors(range), message), order: ['range'] });
  return (
    <>
      <SelectField
        appearance="popover"
        accessibilityLabel={label}
        value={value.preset}
        options={Object.entries(labels)
          .filter(([key]) => inherit || key !== 'INHERIT')
          .map(([key, text]) => ({ value: key as TimeFilter['preset'], label: t(text) }))}
        onValueChange={(preset) => {
          if (preset === 'CUSTOM') {
            setRange({ start: value.start ?? today, end: value.end ?? today });
            form.reset();
            setOpen(true);
          } else onChange({ preset });
        }}
      />
      {value.preset === 'CUSTOM' && (
        <Button
          intent="link"
          onPress={() => {
            setRange({ start: value.start!, end: value.end! });
            form.reset();
            setOpen(true);
          }}
        >
          {formatBusinessDate(value.start!, intl)} – {formatBusinessDate(value.end!, intl)}
        </Button>
      )}
      {open && (
        <Form
          form={form}
          onSubmit={() => {
            onChange({ preset: 'CUSTOM', ...range });
            setOpen(false);
          }}
        >
          <DesktopOverlay
            mode="dialog"
            title={label}
            onClose={() => setOpen(false)}
            footer={
              <>
                <Button intent="outline" onPress={() => setOpen(false)}>
                  {t('Hủy')}
                </Button>
                <Form.Submit>{t('Áp dụng')}</Form.Submit>
              </>
            }
          >
            <YStack gap={12}>
              <DateRangeField label={t('Khoảng ngày')} name="range" value={range} onValueChange={setRange} />
              <Text muted>{t('Múi giờ: {0}', timeZone)}</Text>
            </YStack>
          </DesktopOverlay>
        </Form>
      )}
    </>
  );
}
