import { Bell, Clock, ListChecks, ShieldCheck, StatusPill, TriangleAlert, Users } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import type { ReactNode } from 'react';
import { useConsoleText } from '@/shared/i18n';
import { toneWord, type RankedStep } from '../model/process-stage-health';
import { stepVerdict, VIOLATION_TONES } from '../model/process-step-verdict';
import { VIOLATION_PERCENT, MIN_GRADED_RUNS, type DeviationTone } from '../model/process-step-standard';
import { Figure, Figures } from './process-figure';
import live from './process-live.module.css';
import styles from './process-step-drawer.module.css';

const PILL_TONE = { good: 'success', watch: 'warning', warn: 'warning', bad: 'danger' } as const;
const BAR_TONES: DeviationTone[] = ['good', ...VIOLATION_TONES];

/** One step over the viewed span: why it has its colour, how its runs spread and the cases standing on it now. */
export function ProcessStepDrawer({
  title,
  stageLabel,
  row,
  running,
  late,
  thresholdSeconds,
  windowLabel,
  formatDuration,
  onOpenSettings,
  onClose,
  children,
}: {
  title: string;
  /** Absent when the drawer shows a stage itself. */
  stageLabel?: string;
  row?: RankedStep;
  /** Cases on the step now; null while live data is unknown. */
  running: number | null;
  late: number | null;
  thresholdSeconds: number | null;
  windowLabel: string;
  formatDuration: (seconds: number | null | undefined) => string;
  onOpenSettings?: () => void;
  onClose: () => void;
  /** The cases standing on the step. */
  children: ReactNode;
}) {
  const { t } = useConsoleText();
  const verdict = stepVerdict(row);
  const measured = row?.measured;
  const reason = {
    none: t('Chưa có lượt nào xong {0}.', windowLabel),
    noStandard: t('Bước này chưa có chuẩn để so.'),
    few: t('Mới chấm được {0} lượt, cần ít nhất {1} lượt mới kết luận.', verdict.graded, MIN_GRADED_RUNS),
    good: t('{0}% lượt vi phạm, dưới mốc {1}% nên bước đạt.', verdict.percent, VIOLATION_PERCENT),
    violated: t(
      '{0}% lượt vi phạm, từ mốc {1}% trở lên. Bước lấy màu của mức có nhiều lượt nhất: {2}.',
      verdict.percent,
      VIOLATION_PERCENT,
      verdict.tone ? toneWord(verdict.tone, t) : '',
    ),
  }[verdict.kind];
  return (
    <DesktopOverlay
      size="detail"
      showClose
      eyebrow={stageLabel}
      title={title}
      titleAside={
        <StatusPill compact tone={verdict.tone ? PILL_TONE[verdict.tone] : 'neutral'}>
          {verdict.tone
            ? toneWord(verdict.tone, t)
            : verdict.kind === 'noStandard'
              ? t('Chưa có chuẩn')
              : t('Chưa đủ dữ liệu')}
        </StatusPill>
      }
      onClose={onClose}
    >
      <Figures>
        <Figure icon={<TriangleAlert size={20} color="$primary" />} label={t('Tỉ lệ vi phạm')}>
          <strong>{verdict.graded ? `${verdict.percent}%` : '—'}</strong>
        </Figure>
        <Figure icon={<Clock size={20} color="$primary" />} label={t('Trung bình')}>
          <strong>{measured ? formatDuration(measured.meanSeconds) : '—'}</strong>
        </Figure>
        <Figure icon={<ShieldCheck size={20} color="$primary" />} label={t('Chuẩn')}>
          <strong>{formatDuration(measured?.standardSeconds)}</strong>
        </Figure>
        <Figure icon={<Users size={20} color="$primary" />} label={t('Đang chạy')}>
          <strong>{running == null ? '—' : t('{0} lượt', running)}</strong>
          {late ? <small className={styles.late}>{t('{0} lượt đang trễ', late)}</small> : null}
        </Figure>
      </Figures>
      <section className={styles.card}>
        <h3>
          <ListChecks size={16} color="$primary" /> {t('Các lượt đã xong {0}', windowLabel)}
        </h3>
        {verdict.graded > 0 && (
          <>
            <div className={`${styles.bar} ${live.toneScale}`} aria-hidden="true">
              {BAR_TONES.map(
                (tone) =>
                  verdict.runs[tone] > 0 && <i key={tone} data-tone={tone} style={{ flexGrow: verdict.runs[tone] }} />,
              )}
            </div>
            <ul className={`${styles.legend} ${live.toneScale}`}>
              {BAR_TONES.map((tone) => (
                <li key={tone}>
                  <i data-tone={tone} aria-hidden="true" />
                  <span>{toneWord(tone, t)}</span>
                  <strong>{verdict.runs[tone]}</strong>
                </li>
              ))}
            </ul>
          </>
        )}
        <p>{reason}</p>
      </section>
      <section className={styles.card}>
        <div className={styles.mark}>
          <span>
            <Bell size={16} color="$primary" /> {t('Mốc báo trễ')}
          </span>
          <strong>{thresholdSeconds == null ? t('Chưa đặt') : formatDuration(thresholdSeconds)}</strong>
          {onOpenSettings && (
            <button type="button" onClick={onOpenSettings}>
              {thresholdSeconds == null ? t('Đặt mốc báo trễ') : t('Đổi trong cài đặt')}
            </button>
          )}
        </div>
      </section>
      <section className={styles.card}>
        <h3>
          <Users size={16} color="$primary" />
          {late ? t('Lượt đang trễ') : t('Các lượt ở bước này')}
        </h3>
        <div className={styles.visits}>{children}</div>
      </section>
    </DesktopOverlay>
  );
}
