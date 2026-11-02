import { ArrowRight } from '@di/ui';
import type { ReactNode } from 'react';
import { useConsoleText } from '@/shared/i18n';
import { toneWord, type HealthTone, type RankedStep } from '../model/process-stage-health';
import { caseToneCounts, lateCaseCount, stepToneCounts } from '../model/process-day-summary';
import type { WorkflowProcess, WorkflowVisit } from '../model/process-workspace-model';
import live from './process-live.module.css';

/** Slices along the ring, drawn on a 100-long circumference so a share is its own length. */
const RING = 100;
const TONES: HealthTone[] = ['good', 'watch', 'warn', 'bad'];

/** Total cases in the ring: the running ones by how their clock reads, then the finished ones in one neutral colour. */
function CaseRing({
  slices,
  total,
  totalLabel,
}: {
  slices: { key: string; tone: string; value: number }[];
  total: number | null;
  totalLabel: string;
}) {
  const sum = slices.reduce((count, slice) => count + slice.value, 0);
  let offset = 0;
  return (
    <svg className={live.ring} viewBox="0 0 100 100" role="img" aria-label={`${totalLabel}: ${total ?? '—'}`}>
      <g transform="rotate(-90 50 50)">
        <circle className={live.ringTrack} cx="50" cy="50" r="38" pathLength={RING} />
        {slices.map((slice) => {
          const length = (slice.value / sum) * RING;
          const arc = (
            <circle
              key={slice.key}
              className={live.ringArc}
              data-tone={slice.tone}
              cx="50"
              cy="50"
              r="38"
              pathLength={RING}
              strokeDasharray={`${length} ${RING - length}`}
              strokeDashoffset={-offset}
            />
          );
          offset += length;
          return arc;
        })}
      </g>
      <text className={live.ringTotal} x="50" y="52" textAnchor="middle">
        {total ?? '—'}
      </text>
      <text className={live.ringLabel} x="50" y="63" textAnchor="middle">
        {totalLabel}
      </text>
    </svg>
  );
}

/** Beside the process line: the day in one ring and a bar per step reading, with the full step list one tap away. */
export function ProcessOperationsOverview({
  process,
  known,
  toneOf,
  completed,
  rows,
  windowLabel,
  peakHours,
  onViewSteps,
}: {
  process: WorkflowProcess;
  /** Live cases are known; otherwise the ring is grey and says so. */
  known: boolean;
  /** Colour of a case's clock; absent while it has no verdict. */
  toneOf: (visit: WorkflowVisit) => HealthTone | undefined;
  /** Cases finished in the viewed span; absent means unmeasured. */
  completed?: number;
  /** The process's steps with the tone each reads as, the slowest first. */
  rows: RankedStep[];
  /** Name of the viewed span, such as "hôm nay" or "7 ngày". */
  windowLabel: string;
  /** The section of busy hours of the process, which the host reads from the server. */
  peakHours?: ReactNode;
  onViewSteps: () => void;
}) {
  const { t } = useConsoleText();
  const cases = caseToneCounts(process.visits, toneOf);
  const late = lateCaseCount(cases);
  const worstLate = cases.bad > 0 ? 'bad' : 'warn';
  const total = completed == null ? null : cases.cases + completed;
  // Finished cases are drawn only when their number is known, so the ring and its total never disagree.
  const slices = [
    { key: 'good', tone: 'good', value: cases.good },
    { key: 'none', tone: 'none', value: cases.unrated },
    { key: 'watch', tone: 'watch', value: cases.watch },
    { key: 'warn', tone: 'warn', value: cases.warn },
    { key: 'bad', tone: 'bad', value: cases.bad },
    { key: 'done', tone: 'done', value: completed ?? 0 },
  ].filter((slice) => slice.value > 0);
  const counts = stepToneCounts(rows);
  // One row per reading, in the order of the scale; steps without a standard or without data share the grey row.
  const readings = [
    ...TONES.map((tone) => ({ key: tone, tone: tone as string, value: counts[tone], label: toneWord(tone, t) })),
    { key: 'none', tone: 'none', value: counts.noStandard + counts.noData, label: t('Chưa đủ dữ liệu') },
  ];
  return (
    <section className={live.overview} aria-label={t('Tổng quan vận hành')}>
      <div className={live.overviewSection}>
        <div className={live.overviewHeading}>
          <h2>{t('Tổng quan')}</h2>
          <span className={live.quiet}>{windowLabel}</span>
        </div>
        {known ? (
          <div className={live.ringBox}>
            <CaseRing slices={slices} total={total} totalLabel={t('Tổng số lượt')} />
            <ul className={live.ringLegend}>
              <li>
                <i data-tone="done" />
                <span>{t('Đã xong')}</span>
                <strong>{completed ?? '—'}</strong>
              </li>
              <li>
                <i data-tone="good" />
                <span>
                  {t('Đang chạy')}
                  {cases.watch > 0 && <small className={live.quiet}> ({t('trong đó {0} sắp trễ', cases.watch)})</small>}
                </span>
                <strong>{cases.cases - late}</strong>
              </li>
              <li>
                <i data-tone={late > 0 ? worstLate : 'bad'} />
                <span>{t('Trễ')}</span>
                <strong>{late}</strong>
              </li>
            </ul>
            {completed == null && <p className={live.quiet}>{t('Chưa có số lượt đã xong')}</p>}
          </div>
        ) : (
          <div className={live.ringBox}>
            <CaseRing slices={[]} total={null} totalLabel={t('Tổng số lượt')} />
            <p className={live.quiet}>{t('Chưa có dữ liệu đang chạy.')}</p>
          </div>
        )}
      </div>
      {peakHours}
      <div className={live.overviewSection}>
        <div className={live.overviewHeading}>
          <h3>{t('Các bước')}</h3>
          {rows.length > 0 && (
            <button type="button" className={live.overviewLink} onClick={onViewSteps}>
              {t('Chi tiết')} <ArrowRight size={14} />
            </button>
          )}
        </div>
        {counts.total > 0 && (
          <ul className={live.stepReadings}>
            {readings.map((reading) => (
              <li key={reading.key}>
                <span>{reading.label}</span>
                <i className={live.readingTrack} aria-hidden>
                  <i data-tone={reading.tone} style={{ width: `${(reading.value / counts.total) * 100}%` }} />
                </i>
                <strong>{reading.value}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
