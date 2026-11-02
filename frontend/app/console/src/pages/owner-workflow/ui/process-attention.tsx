import { useConsoleText } from '@/shared/i18n';
import { MAX_LATE_CASES, type LateCase } from '../model/process-attention';
import { caseCode } from '../model/process-case-code';
import styles from './process-live.module.css';

/** The cases running late right now, most overdue first. Nothing is drawn while none is late. */
export function ProcessAttention({
  items,
  formatDuration,
  onSelect,
}: {
  items: LateCase[];
  formatDuration: (seconds: number | null | undefined) => string;
  onSelect: (item: LateCase) => void;
}) {
  const { t } = useConsoleText();
  if (!items.length) return null;
  const shown = items.slice(0, MAX_LATE_CASES);
  return (
    <section className={styles.attention} aria-label={t('Đang bị trễ')}>
      <h2>{t('Đang bị trễ')}</h2>
      <ul>
        {shown.map((item) => (
          <li key={item.visit.id}>
            <button type="button" onClick={() => onSelect(item)}>
              <span className={styles.attentionMain}>
                <strong>
                  {item.visit.guestName
                    ? t('Lượt {0}, khách {1}', caseCode(item.visit.caseId), item.visit.guestName)
                    : t('Lượt {0}', caseCode(item.visit.caseId))}
                </strong>
                <small>{t('{0}, bước {1}, phụ trách: {2}', item.processLabel, item.stepLabel, item.ownerName)}</small>
              </span>
              <span className={styles.attentionWait}>
                <b>{formatDuration(item.elapsedSeconds)}</b>
                {item.limitSeconds != null && (
                  <small>{t('quá {0} là bị trễ', formatDuration(item.limitSeconds))}</small>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {items.length > shown.length && (
        <p className={styles.attentionMore}>{t('Còn {0} lượt trễ khác', items.length - shown.length)}</p>
      )}
    </section>
  );
}
