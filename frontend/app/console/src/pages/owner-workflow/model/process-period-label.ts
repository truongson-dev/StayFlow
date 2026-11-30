import { isCustomPeriod, type ProcessPeriod } from '@repo/entities/process-map';
import type { useConsoleText } from '@/shared/i18n';

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Name of a span after "trung bình" and the like: "hôm nay", "trong 7 ngày qua", "ngày 12/10" or "từ 10/10 đến 12/10". */
export function periodLabel(period: ProcessPeriod, t: ReturnType<typeof useConsoleText>['t']) {
  if (!isCustomPeriod(period)) return period.days === 1 ? t('hôm nay') : t('trong {0} ngày qua', period.days);
  return period.from === period.to
    ? t('ngày {0}', dayMonth(period.from))
    : t('từ {0} đến {1}', dayMonth(period.from), dayMonth(period.to));
}
