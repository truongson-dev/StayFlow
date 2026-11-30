import { Text } from '@di/ui';
import {
  auditChangeDelta,
  auditDetailChanges,
  auditFieldLabel,
  auditFieldValue,
  type PresentationContext,
} from '../model/audit-presentation';
import styles from './hotel-audit.module.css';

function StoredValue({ field, value, context }: { field: string; value: unknown; context: PresentationContext }) {
  const { t } = context;
  if (!['items', 'lines'].includes(field) || !Array.isArray(value))
    return <Text>{auditFieldValue(field, value, context)}</Text>;
  const row = (item: unknown, index: number) => {
    const fields = item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : {};
    const name = fields.itemName ?? fields.name ?? fields.itemCode;
    return (
      <div className={styles.auditLine} key={index}>
        <Text fontWeight="600">
          {index + 1}. {typeof name === 'string' && name.trim() ? name : t('Tên mặt hàng chưa được lưu')}
        </Text>
        <div className={styles.auditLineFacts}>
          {Object.entries(fields)
            .filter(
              ([key, v]) =>
                auditFieldLabel(key) &&
                !key.endsWith('Id') &&
                !['itemName', 'name'].includes(key) &&
                v != null &&
                v !== name,
            )
            .map(([key, v]) => (
              <Text key={key} muted>
                {t(auditFieldLabel(key)!)}: {auditFieldValue(key, v, context)}
              </Text>
            ))}
        </div>
      </div>
    );
  };
  return (
    <div className={styles.auditLines}>
      {value.length === 0 && <Text muted>{t('Chưa có')}</Text>}
      {value.slice(0, 3).map(row)}
      {value.length > 3 && (
        <details className={styles.auditMore}>
          <summary>
            {t('Xem các mặt hàng còn lại')} ({value.length - 3})
          </summary>
          {value.slice(3).map((item, index) => row(item, index + 3))}
        </details>
      )}
    </div>
  );
}

export function AuditChangeDetails({ context }: { context: PresentationContext }) {
  const { event, t } = context;
  const changes = auditDetailChanges(event);
  if (!changes.length) return null;
  const creation = /\.(create|created)$/.test(event.actionCode) && changes.every(([, c]) => c.before == null);
  return (
    <section className={styles.detailSection}>
      <h3 className={styles.detailSectionTitle}>{t(creation ? 'Thông tin được tạo' : 'Chi tiết thay đổi')}</h3>
      <div className={creation ? styles.createdFacts : styles.detailChanges}>
        {changes.map(([key, change]) => {
          const array = ['items', 'lines'].includes(key);
          const delta = auditChangeDelta(key, change.before, change.after, context);
          return (
            <div key={key} className={`${styles.detailChangeRow} ${creation && array ? styles.createdLines : ''}`}>
              <Text fontWeight="600">{t(auditFieldLabel(key)!)}</Text>
              {change.changed === true && !('before' in change) && !('after' in change) ? (
                <Text muted>{t('Đã thay đổi; nội dung chi tiết không được lưu trong lịch sử.')}</Text>
              ) : creation ? (
                <StoredValue field={key} value={change.after} context={context} />
              ) : (
                <div className={`${styles.detailChangeValues} ${array ? styles.lineComparison : ''}`}>
                  {(['before', 'after'] as const).map((side, index) => (
                    <div key={side} className={index === 0 ? styles.detailBefore : styles.detailAfter}>
                      <Text muted>{t(index === 0 ? 'Trước thay đổi' : 'Sau thay đổi')}</Text>
                      {typeof change[`${side}Label`] === 'string' ? (
                        <Text>{change[`${side}Label`] as string}</Text>
                      ) : side in change ? (
                        <StoredValue field={key} value={change[side]} context={context} />
                      ) : (
                        <Text muted>{t(index === 0 ? 'Chưa lưu giá trị trước đó' : 'Chưa lưu giá trị sau đó')}</Text>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {delta && <Text className={styles.detailDelta}>{delta}</Text>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
