import { DateRangePicker, type DateRange } from '@di/ui';
import { PROCESS_PERIOD_MAX_DAYS, isCustomPeriod, type ProcessPeriod } from '@repo/entities/process-map';
import { addDays, daysBetween } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

/** Calendar beside the preset spans: a day or a range of days up to today, which every figure then follows. */
export function ProcessDateRange({
  period,
  today,
  onPeriodChange,
}: {
  period: ProcessPeriod;
  today: string;
  onPeriodChange: (period: ProcessPeriod) => void;
}) {
  const { t } = useConsoleText();
  const choose = ({ start, end }: DateRange) => {
    // The server reads at most this many days; a longer pick keeps its last day and cuts the start.
    const from =
      daysBetween(start, end) + 1 > PROCESS_PERIOD_MAX_DAYS ? addDays(end, 1 - PROCESS_PERIOD_MAX_DAYS) : start;
    onPeriodChange({ days: daysBetween(from, end) + 1, from, to: end });
  };
  return (
    <DateRangePicker
      label={t('Chọn ngày hoặc khoảng ngày')}
      placeholder={t('Chọn ngày')}
      value={isCustomPeriod(period) ? { start: period.from, end: period.to } : null}
      onValueChange={choose}
      max={today}
    />
  );
}
