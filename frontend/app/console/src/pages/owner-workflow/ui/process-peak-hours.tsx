import { LoadFailedState } from '@di/ui';
import { memo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { processLoadQueryOptions, type ProcessPeriod } from '@repo/entities/process-map';
import { useConsoleText } from '@/shared/i18n';
import {
  barTooltip,
  labelEvery,
  loadBars,
  loadToneWord,
  LOAD_TONES,
  peakBar,
  peakSummary,
} from '../model/process-load-view';
import live from './process-live.module.css';

/**
 * When the viewed process is busiest: one bar for each of the 24 hours of the day, stacked by how those cases read.
 * Over several days the hours add up across the days, so the bars show the usual rhythm rather than one day.
 */
export const ProcessPeakHours = memo(function ProcessPeakHours({
  client,
  sessionScope,
  accommodationId,
  processId,
  period,
  windowLabel,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  processId: string;
  period: ProcessPeriod;
  /** Name of the span, such as "hôm nay" or "ngày 12/10". */
  windowLabel: string;
}) {
  const { t } = useConsoleText();
  const [active, setActive] = useState<number | null>(null);
  const load = useQuery(processLoadQueryOptions(client, sessionScope, { accommodationId, processId, period }));
  const bars = loadBars(load.data?.hours ?? []);
  const peak = peakBar(bars);
  const hovered = bars.find((bar) => bar.hour === active);
  const step = labelEvery(bars.length);
  return (
    <div className={live.overviewSection}>
      <div className={live.overviewHeading}>
        <h3>{t('Giờ cao điểm')}</h3>
        <span className={live.quiet}>{period.days === 1 ? windowLabel : t('cộng dồn {0} ngày', period.days)}</span>
      </div>
      {load.isError && !load.data ? (
        <LoadFailedState message={t('Chưa tải được giờ cao điểm.')} onRetry={() => void load.refetch()} />
      ) : load.isPending ? (
        <p className={live.quiet}>{t('Đang tải…')}</p>
      ) : !peak ? (
        <p className={live.quiet}>{t('Chưa có lượt nào trong khoảng này')}</p>
      ) : (
        <>
          <p className={live.quiet} aria-live="polite">
            {hovered ? barTooltip(hovered, t) : peakSummary(peak, t)}
          </p>
          <ul className={live.loadChart} aria-label={t('Số lượt theo giờ bắt đầu')}>
            {bars.map((bar, index) => (
              <li
                key={bar.hour}
                tabIndex={0}
                aria-label={barTooltip(bar, t)}
                data-peak={bar.hour === peak.hour}
                onMouseEnter={() => setActive(bar.hour)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(bar.hour)}
                onBlur={() => setActive(null)}
              >
                <div className={live.loadColumn}>
                  <i style={{ flexGrow: 1 - bar.scale }} />
                  <div className={live.loadStack} style={{ flexGrow: bar.scale }}>
                    {bar.parts.map((part) => (
                      <i key={part.tone} data-tone={part.tone} style={{ flexGrow: part.count }} />
                    ))}
                  </div>
                </div>
                <span aria-hidden="true">{index % step === 0 ? bar.hour : ''}</span>
              </li>
            ))}
          </ul>
          <ul className={live.barLegend} aria-label={t('Chú thích màu')}>
            {LOAD_TONES.map((tone) => (
              <li key={tone}>
                <i data-tone={tone} />
                <span>{loadToneWord(tone, t)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
});
