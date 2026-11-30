import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { Button, CheckCircle, Clock, ShieldCheck, StatusPill, Text, TriangleAlert } from '@di/ui';
import { SelectField, surfaceStyles as surface } from '@di/ui/desktop.web';
import { useState, type ReactNode } from 'react';
import { useConsoleText } from '@/shared/i18n';
import { trendSummary, weightedMeanFigure, windowLabels, periodFigure } from '../model/process-period-stats';
import { countSteps, periodSteps, type PeriodStep } from '../model/process-step-performance';
import { deviationPercent } from '../model/process-step-standard';
import type { WorkflowProcess } from '../model/process-workspace-model';
import { toneWord } from '../model/process-stage-health';
import { signedPercent } from '../model/percent-text';
import { Figure, Figures } from './process-figure';
import { ProcessLineChart } from './process-line-chart';
import styles from './process-report.module.css';
import { VerdictStrip } from './verdict-strip';

const PRIMARY = 'var(--primary)';
const STANDARD = 'var(--muted)';
const PILL_TONE = { good: 'success', watch: 'warning', warn: 'warning', bad: 'danger' } as const;
/** Charts read in seconds until a typical value passes two minutes. */
const MINUTE_AXIS_FROM_SECONDS = 120;
/** The time trend reads at least a week, so a one-day period still draws a line. */
const TREND_MIN_DAYS = 7;

/** Steps over their standard first, the worst on top; steps without a standard keep process order at the end. */
const bySeverity = (a: PeriodStep, b: PeriodStep) =>
  a.deviation == null || b.deviation == null
    ? Number(a.deviation == null) - Number(b.deviation == null)
    : b.deviation - a.deviation;
const arrowText = (value: number) => `${value > 0 ? '↑' : '↓'}${Math.abs(value)}%`;
const isOver = (item: PeriodStep) => item.tone != null && item.tone !== 'good';
const cell = (key: string, title: string, render: (row: PeriodStep) => ReactNode) => ({
  key,
  title,
  width: 120,
  align: 'right' as const,
  render: (row: PeriodStep) => <Text>{render(row)}</Text>,
});

/** Process report for the chosen window: one verdict, its figures, one step's days and every step ranked worst first. */
export function ProcessPeriodReport({
  process,
  days,
  windowLabel,
  onSelectStep,
  onOpenStep,
  formatDuration,
}: {
  process: WorkflowProcess;
  days: number;
  /** The chosen window in words, such as "hôm nay". */
  windowLabel: string;
  onSelectStep: (stepId: string) => void;
  onOpenStep: (stepId: string) => void;
  formatDuration: (seconds: number | null) => string;
}) {
  const { t } = useConsoleText();
  const [picked, setPicked] = useState<string>();
  const report = process.periodReport;
  // Same last day as the running tab, so both tabs read the same days of the same report.
  const lastDate = report?.endDate;
  const { endDate, steps } = periodSteps(process, days, lastDate);
  // A step with a standard but too few graded runs has no colour yet, so it is not judged.
  const judged = steps.filter((item) => item.tone != null);
  const over = judged.filter(isOver).sort((a, b) => (b.deviation ?? 0) - (a.deviation ?? 0));
  // Slow and very slow steps are the late ones; steps only about to be late are worded apart.
  const late = over.filter((item) => item.tone === 'warn' || item.tone === 'bad');
  const ordered = [...steps].sort(bySeverity);
  const chosen = steps.find((item) => item.stepId === picked) ?? over[0] ?? ordered[0];
  const choose = (id: string) => {
    setPicked(id);
    onSelectStep(id);
  };
  const completed = report?.completed.length ? periodFigure(report.completed, days, 'sum', 'percent') : undefined;
  const caseMean = report && weightedMeanFigure(report.caseMinutes, report.completed, days);
  const missing = Math.max(0, countSteps(process) - steps.length);
  const trendDays = Math.max(days, TREND_MIN_DAYS);
  const trend = days >= TREND_MIN_DAYS ? { endDate, steps } : periodSteps(process, trendDays, lastDate);
  const trendStep = trend.steps.find((item) => item.stepId === chosen?.stepId);
  // Day-and-month labels whatever the span, so a point can name its date.
  const dates = trend.endDate ? windowLabels(trend.endDate, Math.max(trendDays, 8)).slice(-trendDays) : [];
  const trendMinutes =
    Math.max(...(trendStep?.dailySeconds ?? []).map((value) => value ?? 0), trendStep?.standardSeconds ?? 0) >=
    MINUTE_AXIS_FROM_SECONDS;
  const inUnit = (seconds: number | null) =>
    seconds == null ? null : Math.round((trendMinutes ? seconds / 60 : seconds) * 10) / 10;
  const summary = trendStep && trendSummary(trendStep.dailySeconds, trendStep.standardSeconds, trendStep.warningBands);
  const tips = (trendStep?.dailySeconds ?? []).map((seconds, index) => {
    if (seconds == null || !trendStep) return null;
    const cases = trendStep.dailyCases[index] ?? 0;
    const gap = deviationPercent(seconds, trendStep.standardSeconds);
    return gap == null
      ? t(
          '{0}: trung bình {1}, chưa có thời gian chuẩn, đo {2} lần',
          dates[index] ?? '',
          formatDuration(seconds),
          cases,
        )
      : t(
          '{0}: trung bình {1}, thời gian chuẩn {2}, lệch {3}, đo {4} lần',
          dates[index] ?? '',
          formatDuration(seconds),
          formatDuration(trendStep.standardSeconds),
          signedPercent(gap),
          cases,
        );
  });
  // A shorter case is better; more cases is only a change, so it carries no colour.
  const change = (value: number | undefined, better: 'down' | 'none') =>
    value ? (
      <span className={styles.trend} data-direction={better === 'none' ? undefined : value < 0 ? 'better' : 'worse'}>
        {t('{0} so với kỳ trước', arrowText(value))}
      </span>
    ) : null;
  const gapText = (item: PeriodStep) => {
    if (item.standardSeconds == null) return '—';
    const gap = Math.round(item.meanSeconds - item.standardSeconds);
    return `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${formatDuration(Math.abs(gap))}`;
  };

  if (!report && !steps.length)
    return (
      <section className={styles.panel} aria-label={t('Báo cáo quy trình')}>
        <p className={styles.muted}>{t('Chưa có số liệu.')}</p>
      </section>
    );
  return (
    <div className={styles.layout}>
      {late.length > 0 ? (
        <VerdictStrip
          tone={late.some((item) => item.tone === 'bad') ? 'bad' : 'watch'}
          headline={t('{0} bước đang chậm hơn thời gian chuẩn', late.length)}
        />
      ) : over.length > 0 ? (
        <VerdictStrip tone="watch" headline={t('{0} bước sắp trễ', over.length)} />
      ) : judged.length > 0 ? (
        <VerdictStrip tone="good" headline={t('Các bước đều đạt thời gian chuẩn')} />
      ) : (
        <VerdictStrip
          tone="none"
          headline={
            steps.some((item) => item.deviation != null)
              ? t('Chưa đủ dữ liệu')
              : steps.length
                ? t('Chưa có thời gian chuẩn để so sánh trong khoảng đã chọn.')
                : t('Chưa có số liệu.')
          }
        />
      )}
      <Figures onPage>
        <Figure icon={<CheckCircle size={18} />} label={t('Lượt đã xong {0}', windowLabel)}>
          <strong>{completed ? Math.round(completed.value) : '—'}</strong>
          {change(completed?.change, 'none')}
        </Figure>
        <Figure icon={<Clock size={18} />} label={t('Trung bình mỗi lượt')}>
          <strong>{caseMean ? formatDuration(caseMean.value * 60) : '—'}</strong>
          {change(caseMean?.change, 'down')}
        </Figure>
        <Figure
          icon={judged.length && !over.length ? <ShieldCheck size={18} /> : <TriangleAlert size={18} />}
          label={t('Bước vượt chuẩn')}
          tone={judged.length === 0 ? undefined : late.length ? 'bad' : over.length ? 'watch' : 'good'}
        >
          <strong>{judged.length ? t('{0}/{1} bước', over.length, judged.length) : '—'}</strong>
          {judged.length < steps.length && (
            <span className={styles.trend}>{t('{0} bước chưa đánh giá', steps.length - judged.length)}</span>
          )}
        </Figure>
      </Figures>
      {trendStep && (
        <section className={styles.panel} aria-label={t('Thời gian làm từng ngày, so với thời gian chuẩn')}>
          <div className={styles.heading}>
            <div className={styles.title}>
              <h2>{t('Thời gian làm theo ngày')}</h2>
              <p className={styles.muted}>
                {days < TREND_MIN_DAYS
                  ? t('{0} ngày gần nhất, vì khoảng đã chọn ngắn hơn {0} ngày', TREND_MIN_DAYS)
                  : t('{0} ngày gần nhất', trendDays)}
              </p>
            </div>
            <div className={styles.actions}>
              <div className={styles.picker}>
                <SelectField
                  appearance="popover"
                  accessibilityLabel={t('Chọn bước')}
                  value={trendStep.stepId}
                  onValueChange={choose}
                  options={ordered.map((item) => ({ value: item.stepId, label: item.label }))}
                />
              </div>
              <Button intent="link" onPress={() => onOpenStep(trendStep.stepId)}>
                {t('Xem các lượt đang chạy')}
              </Button>
            </div>
          </div>
          <ProcessLineChart
            label={t('{0} theo ngày', trendStep.label)}
            labels={dates}
            markers
            unit={trendMinutes ? t('phút') : t('giây')}
            tips={tips}
            flagged={summary && { label: t('Ngày chậm hơn chuẩn'), days: summary.flagged }}
            series={[
              {
                key: 'actual',
                label: t('Thực tế trung bình'),
                color: PRIMARY,
                values: trendStep.dailySeconds.map(inUnit),
              },
              ...(trendStep.standardSeconds == null
                ? []
                : [
                    {
                      key: 'standard',
                      label: t('Thời gian chuẩn'),
                      color: STANDARD,
                      dashed: true,
                      values: dates.map(() => inUnit(trendStep.standardSeconds)),
                    },
                  ]),
            ]}
          />
          {summary ? (
            <p className={styles.reading} data-tone={summary.slowDays > 0 ? 'watch' : undefined}>
              {summary.worstIndex == null
                ? t('Cả {0} ngày đều đạt thời gian chuẩn', summary.knownDays)
                : t(
                    'Chậm {0}/{1} ngày. Chậm nhất ngày {2} ({3})',
                    summary.slowDays,
                    summary.knownDays,
                    dates[summary.worstIndex] ?? '',
                    formatDuration(trendStep.dailySeconds[summary.worstIndex] ?? null),
                  )}
            </p>
          ) : (
            <p className={styles.muted}>
              {t('Bước này chưa có thời gian chuẩn nên biểu đồ chỉ hiện thời gian thực tế.')}
            </p>
          )}
          {trendStep.dailySeconds.some((seconds) => seconds == null) && (
            <p className={styles.muted}>{t('Ngày không có lượt nào thì để trống, không tính là 0.')}</p>
          )}
        </section>
      )}
      {steps.length > 0 && (
        <section className={surface.list} aria-label={t('Thời gian của từng bước')}>
          <div className={styles.tableHeading}>
            <h2>{t('Các bước')}</h2>
            <p className={styles.muted}>{t('Bước chậm nhất ở trên cùng. Bấm tên bước để xem theo ngày.')}</p>
          </div>
          <div className={surface.tableFlat}>
            <DataTable
              fit
              appearance="flat"
              label={t('Bảng các bước: tên, trạng thái, chuẩn, trung bình, lệch chuẩn, số lượt, so với kỳ trước')}
              rows={ordered}
              rowKey={(row) => row.stepId}
              current={(row) => row.stepId === chosen?.stepId}
              footer={
                missing > 0 ? (
                  <span className={styles.footNote}>{t('{0} bước chưa có số liệu.', missing)}</span>
                ) : undefined
              }
              columns={[
                {
                  key: 'step',
                  title: t('Bước'),
                  minWidth: 200,
                  render: (row) => (
                    <Button intent="link" justifyContent="flex-start" onPress={() => choose(row.stepId)}>
                      {row.label}
                    </Button>
                  ),
                },
                {
                  key: 'state',
                  title: t('Trạng thái'),
                  width: 130,
                  render: (row) => (
                    <StatusPill compact tone={row.tone ? PILL_TONE[row.tone] : 'neutral'}>
                      {row.tone
                        ? toneWord(row.tone, t)
                        : row.standardSeconds == null
                          ? t('Chưa có chuẩn')
                          : t('Chưa đủ dữ liệu')}
                    </StatusPill>
                  ),
                },
                cell('standard', t('Chuẩn'), (row) => formatDuration(row.standardSeconds)),
                cell('mean', t('Trung bình'), (row) => formatDuration(row.meanSeconds)),
                cell('gap', t('Lệch chuẩn'), (row) => (
                  <span className={styles.tone} data-tone={isOver(row) ? row.tone : undefined}>
                    {gapText(row)}
                  </span>
                )),
                cell('runs', t('Số lượt'), (row) => row.cases),
                cell('change', t('So với kỳ trước'), (row) => (row.changePercent ? arrowText(row.changePercent) : '—')),
              ]}
            />
          </div>
        </section>
      )}
    </div>
  );
}
