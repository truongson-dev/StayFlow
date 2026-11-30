import { useConsoleText } from '@/shared/i18n';
import { toneWord, type RankedStep } from '../model/process-stage-health';
import { overStandardSeconds, stepItemKind, stepScaleShare } from '../model/process-step-groups';
import { signedPercent } from '../model/percent-text';
import { StepBullet } from './process-step-bullet';
import styles from './process-step-performance.module.css';

/** The sign a deviation reads with: "+85%", "0%", "-10%". */

/** One step as a button that opens its detail: in full when it needs a look, compact when it is on standard. */
export function StepItem({
  row,
  formatDuration,
  onSelect,
}: {
  row: RankedStep;
  formatDuration: (seconds: number | null | undefined) => string;
  onSelect: (stepId: string) => void;
}) {
  const { t } = useConsoleText();
  const kind = stepItemKind(row);
  const step = row.measured;
  const standard = step?.standardSeconds;
  const share = step ? stepScaleShare(step) : undefined;
  const over = overStandardSeconds(row);
  const deviation = step?.deviation;
  const standardText = standard == null ? undefined : t('Chuẩn {0}', formatDuration(standard));
  return (
    <button
      type="button"
      className={styles.item}
      data-kind={kind}
      data-tone={row.tone ?? 'none'}
      title={standard == null ? t('Chưa có thời gian chuẩn') : t('Thời gian chuẩn: {0}', formatDuration(standard))}
      onClick={() => onSelect(row.stepId)}
    >
      <i className={styles.dot} aria-hidden="true" />
      <span className={styles.name}>
        <strong>
          {row.label}
          {row.tone && <span className={styles.hidden}>, {toneWord(row.tone, t)}</span>}
        </strong>
        <small>
          {[
            row.stageLabel,
            kind === 'detail' ? undefined : standardText,
            step?.redRuns ? t('{0} lượt đỏ', step.redRuns) : undefined,
            row.lateRunning ? t('{0} lượt đang trễ', row.lateRunning) : undefined,
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
      </span>
      <span className={styles.value}>
        <strong data-empty={step ? undefined : ''}>
          {step ? formatDuration(step.meanSeconds) : t('Chưa có dữ liệu')}
        </strong>
        {kind === 'compact' && step && <StepBullet step={step} />}
        {kind !== 'plain' && deviation != null && <span className={styles.pill}>{signedPercent(deviation)}</span>}
      </span>
      {kind === 'detail' && share != null && (
        <span className={styles.scale} aria-hidden="true">
          <span className={styles.track}>
            <i style={{ width: `${share}%` }} />
          </span>
          {standardText && <small>{standardText}</small>}
        </span>
      )}
      {kind === 'detail' && over != null && over > 0 && (
        <span className={styles.over}>{t('Chậm hơn {0}', formatDuration(over))}</span>
      )}
    </button>
  );
}
