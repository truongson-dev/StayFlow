import { useId, useState } from 'react';
import { Checkbox, Text, Button, ChevronDown, ChevronRight } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import { auditGroups, auditGroup, auditTitle } from '../model/audit-copy';
import { AuditActivityIcon } from './audit-activity-icon';
import styles from './hotel-audit.module.css';

export function AuditFilterTree({
  actions,
  selected,
  onChange,
}: {
  actions: readonly string[];
  selected: readonly string[];
  onChange: (actions: string[]) => void;
}) {
  const { t } = useConsoleText();
  const id = useId();
  const [collapsed, setCollapsed] = useState<string[]>(() =>
    auditGroups.filter(([key]) => !actions.some((action) => auditGroup(action) === key)).map(([key]) => key),
  );
  const toggle = (items: string[], checked: boolean) =>
    onChange(checked ? [...new Set([...selected, ...items])].sort() : selected.filter((item) => !items.includes(item)));
  return (
    <div className={styles.filterTree}>
      <header className={styles.filterHeader}>
        <Text fontWeight="600">{t('Phân loại hoạt động')}</Text>
        <label className={styles.filterOption} htmlFor={`${id}-all`}>
          <Checkbox
            id={`${id}-all`}
            aria-label={t('Tất cả hoạt động')}
            checked={selected.length === 0}
            onCheckedChange={() => onChange([])}
          />
          <Text fontSize={13}>{t('Tất cả hoạt động (không lọc)')}</Text>
        </label>
      </header>
      <div className={styles.filterScroll}>
        {auditGroups.map(([key, label]) => {
          const items = actions.filter((action) => auditGroup(action) === key);
          const count = items.filter((item) => selected.includes(item)).length;
          const open = !collapsed.includes(key);
          return (
            <section key={key} className={styles.filterGroup}>
              <div className={styles.filterGroupHeader}>
                <Checkbox
                  aria-label={t(label)}
                  disabled={!items.length}
                  checked={count === items.length && count > 0 ? true : count ? 'indeterminate' : false}
                  onCheckedChange={(checked) => toggle(items, checked === true)}
                />
                <button
                  type="button"
                  className={styles.filterGroupToggle}
                  aria-expanded={open}
                  aria-controls={`${id}-${key}`}
                  onClick={() => setCollapsed(open ? [...collapsed, key] : collapsed.filter((item) => item !== key))}
                >
                  <AuditActivityIcon group={key} small />
                  <span>{t(label)}</span>
                  {count > 0 && <span className={styles.filterCount}>{count}</span>}
                  {open ? <ChevronDown size={14} color="$muted" /> : <ChevronRight size={14} color="$muted" />}
                </button>
              </div>
              {open && (
                <div id={`${id}-${key}`} className={styles.filterChildren}>
                  {items.length ? (
                    items.map((action) => (
                      <label key={action} className={styles.filterOption} htmlFor={`${id}-${action}`}>
                        <Checkbox
                          id={`${id}-${action}`}
                          aria-label={auditTitle(action, t)}
                          checked={selected.includes(action)}
                          onCheckedChange={(checked) => toggle([action], checked === true)}
                        />
                        <Text fontSize={13}>{auditTitle(action, t)}</Text>
                      </label>
                    ))
                  ) : (
                    <Text muted fontSize={12}>
                      {t('Chưa có hoạt động được ghi nhận')}
                    </Text>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <footer className={styles.filterFooter}>
        <Text muted fontSize={12}>
          {selected.length ? t('Đã chọn {0} loại hoạt động', [selected.length]) : t('Tất cả hoạt động')}
        </Text>
        <Button intent="ghost" disabled={!selected.length} onPress={() => onChange([])}>
          {t('Xóa bộ lọc hoạt động')}
        </Button>
      </footer>
    </div>
  );
}
