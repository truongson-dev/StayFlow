import type { ReactNode } from 'react';
import { TriangleAlert } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import type { RankedStep } from '../model/process-stage-health';
import { stepGroups } from '../model/process-step-groups';
import { StepItem } from './process-step-item';
import styles from './process-step-performance.module.css';

interface StepListProps {
  rows: RankedStep[];
  formatDuration: (seconds: number | null | undefined) => string;
  onSelect: (stepId: string) => void;
}

function StepList({ rows, formatDuration, onSelect }: StepListProps) {
  return (
    <ul className={styles.list}>
      {rows.map((row) => (
        <li key={row.stepId}>
          <StepItem row={row} formatDuration={formatDuration} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

/** A heading over the steps that read alike; the steps sit on the drawer itself, not in a card of their own. */
function Group({
  tone,
  icon,
  title,
  children,
}: {
  tone: 'bad' | 'watch';
  icon?: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.group} data-tone={tone}>
      <header className={styles.groupHeader}>
        {icon}
        <strong>{title}</strong>
      </header>
      {children}
    </section>
  );
}

/** Only the steps that need attention: slow and very slow first, then those about to be late. */
export function AttentionPanel({ rows, searching, ...list }: StepListProps & { searching: boolean }) {
  const { t } = useConsoleText();
  const { priority, watch } = stepGroups(rows);
  if (!priority.length && !watch.length) {
    return <p className={styles.empty}>{searching ? t('Không có bước nào khớp') : t('Không có bước nào cần chú ý')}</p>;
  }
  return (
    <div className={styles.panel}>
      {priority.length > 0 && (
        <Group tone="bad" icon={<TriangleAlert size={18} />} title={t('Ưu tiên xử lý')}>
          <StepList rows={priority} {...list} />
        </Group>
      )}
      {watch.length > 0 && (
        <Group tone="watch" title={t('Sắp trễ')}>
          <StepList rows={watch} {...list} />
        </Group>
      )}
    </div>
  );
}

/** Every step flat, in the order of `rows`. */
export function AllPanel(list: StepListProps) {
  const { t } = useConsoleText();
  if (!list.rows.length) return <p className={styles.empty}>{t('Không có bước nào khớp')}</p>;
  return <StepList {...list} />;
}
