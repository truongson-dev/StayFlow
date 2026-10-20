import { ChevronLeft, ChevronRight, RefreshCw } from '../icons';
import styles from './pager.module.css';
import { Button } from './button';
import { SelectField } from './select-field';
import { useUiText } from '../i18n/use-ui-text';

import type { PaginationProps } from './pager-state';
export { PAGE_SIZE, PAGE_SIZES, usePagination } from './pager-state';
export type { PaginationProps } from './pager-state';

function pageList(page: number, pageCount: number): (number | '…')[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i);
  const pages = new Set<number>([0, pageCount - 1, page - 1, page, page + 1]);
  if (page <= 2) [1, 2, 3].forEach((p) => pages.add(p));
  if (page >= pageCount - 3) [pageCount - 4, pageCount - 3, pageCount - 2].forEach((p) => pages.add(p));
  const sorted = [...pages].filter((p) => p >= 0 && p < pageCount).sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - (sorted[i - 1] as number) > 1) out.push('…');
    out.push(p);
  });
  return out;
}

/**
 * The one pagination of the desktop apps (R5-14). With a `total` it shows the row range and numbered pages; with
 * `hasNext` (a server page without a total) it shows the page number between previous and next. An optional page
 * size select and update time follow. Nothing renders for an empty list, or while there is a single page and no size
 * to choose.
 */
export function Pagination({
  page,
  size,
  total,
  hasNext,
  onPage,
  sizes,
  onSize,
  updatedAt,
  disabled = false,
  label,
  showRange = true,
  compact = false,
  onRefresh,
}: PaginationProps) {
  const t = useUiText();
  const known = total !== undefined;
  const pageCount = known ? Math.max(1, Math.ceil(total / size)) : page + (hasNext ? 2 : 1);
  const sizing = !!(sizes?.length && onSize);
  // An empty list has nothing to page through: no "0–0 trong 0" over an active page 1 (R6 Low).
  if ((pageCount <= 1 && !sizing) || total === 0) return null;
  const last = pageCount - 1;
  return (
    <nav className={`${styles.pager} ${compact ? styles.compact : ''}`} aria-label={label ?? t('Phân trang')}>
      {showRange && (
        <span className={styles.range}>
          {known
            ? t('{0}–{1} trong {2}', page * size + 1, Math.min(total, (page + 1) * size), total)
            : t('Trang {0}', page + 1)}
        </span>
      )}
      <div className={styles.controls}>
        {sizing && (
          <div className={styles.size}>
            <SelectField
              accessibilityLabel={t('Số dòng mỗi trang')}
              appearance="desktop"
              value={String(size)}
              onValueChange={(value) => onSize?.(Number(value))}
              options={(sizes ?? []).map((option) => ({ value: String(option), label: t('{0} / trang', option) }))}
            />
          </div>
        )}
        <Button
          intent="outline"
          iconOnly
          aria-label={t('Trang trước')}
          disabled={disabled || page === 0}
          onPress={() => onPage(page - 1)}
        >
          <ChevronLeft color="$actionTextThemed" />
        </Button>
        {(known && !compact ? pageList(page, pageCount) : [page]).map((item, index) =>
          item === '…' ? (
            <span key={`gap-${index}`} className={styles.gap} aria-hidden="true">
              …
            </span>
          ) : (
            <Button
              key={item}
              intent={item === page ? 'primary' : 'outline'}
              iconOnly
              aria-label={t('Trang {0}', item + 1)}
              aria-current={item === page ? 'page' : undefined}
              disabled={disabled}
              onPress={() => onPage(item)}
            >
              {item + 1}
            </Button>
          ),
        )}
        <Button
          intent="outline"
          iconOnly
          aria-label={t('Trang sau')}
          disabled={disabled || page >= last}
          onPress={() => onPage(page + 1)}
        >
          <ChevronRight color="$actionTextThemed" />
        </Button>
        {!!updatedAt && <span className={styles.range}>{t('Cập nhật lúc {0}', updatedAt)}</span>}
      </div>
      {compact && onRefresh && (
        <Button intent="ghost" iconOnly aria-label={t('Làm mới')} disabled={disabled} onPress={onRefresh}>
          <RefreshCw size={16} color="$actionTextThemed" />
        </Button>
      )}
    </nav>
  );
}
