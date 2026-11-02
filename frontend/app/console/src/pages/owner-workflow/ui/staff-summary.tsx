import { CheckCircle, Clock, ListChecks, Users, type IconProps } from '@di/ui';
import type { ComponentType } from 'react';
import { useConsoleText } from '@/shared/i18n';
import type { StaffSummary } from '../model/staff-performance-view';
import styles from './staff-performance.module.css';

function Card({
  icon: Icon,
  title,
  value,
  unit,
  note,
  percent,
}: {
  icon: ComponentType<IconProps>;
  title: string;
  value: string;
  unit?: string;
  note: string;
  /** Fills a bar under the figure; without it the card shows no bar. */
  percent?: number | null;
}) {
  return (
    <div className={styles.card}>
      <i className={styles.cardIcon}>
        <Icon size={20} />
      </i>
      <div className={styles.cardBody}>
        <span>{title}</span>
        <strong>
          {value}
          {unit && <small>{unit}</small>}
        </strong>
        {percent != null && (
          <span className={styles.bar} aria-hidden="true">
            <i style={{ width: `${Math.min(100, percent)}%` }} />
          </span>
        )}
        <small>{note}</small>
      </div>
    </div>
  );
}

/** The roster's four headline figures: who is on shift, what is done, how busy they are and what is in hand. */
export function StaffSummaryCards({ summary, windowLabel }: { summary: StaffSummary; windowLabel: string }) {
  const { t } = useConsoleText();
  const onShift = summary.total ? Math.round((summary.onDuty / summary.total) * 100) : null;
  return (
    <section className={styles.cards} aria-label={t('Tổng quan nhân viên')}>
      <Card
        icon={Users}
        title={t('Đang trong ca')}
        value={`${summary.onDuty} / ${summary.total}`}
        unit={t('nhân viên')}
        note={onShift == null ? '—' : `${onShift}%`}
        percent={onShift}
      />
      <Card
        icon={CheckCircle}
        title={t('Việc đã xong')}
        value={String(summary.completed)}
        unit={t('việc')}
        note={windowLabel}
      />
      <Card
        icon={Clock}
        title={t('Công suất trung bình')}
        value={summary.averagePercent == null ? '—' : `${summary.averagePercent}%`}
        note={t('Của những người có dữ liệu')}
        percent={summary.averagePercent}
      />
      <Card
        icon={ListChecks}
        title={t('Việc đang làm')}
        value={String(summary.open)}
        unit={t('việc')}
        note={t('{0} người đang giữ việc', summary.holding)}
      />
    </section>
  );
}
