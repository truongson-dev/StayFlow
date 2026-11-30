import { XStack, YStack } from 'tamagui';
import { ChevronLeft, ChevronRight } from '../icons';
import { useUiText } from '../i18n/use-ui-text';
import { Button } from './button';
import { Text } from './typography';
import type { PaginationProps } from './pager-state';
export { usePagination, PAGE_SIZE, PAGE_SIZES } from './pager-state';

const WINDOW = 3;

/**
 * The page numbers a phone-width pager shows: at most three consecutive pages around [page], then a gap and the
 * last page while it lies further on; the last page right after the window needs no gap. Zero-based pages;
 * `'gap'` marks the ellipsis.
 */
export function compactPageWindow(page: number, pageCount: number): Array<number | 'gap'> {
  const first = Math.max(0, Math.min(page - 1, pageCount - WINDOW));
  const pages: Array<number | 'gap'> = [];
  for (let index = first; index < Math.min(pageCount, first + WINDOW); index += 1) pages.push(index);
  const last = pageCount - 1;
  // A gap that would hide a single page shows that page instead.
  if (first + WINDOW < last) pages.push(first + WINDOW === last - 1 ? last - 1 : 'gap');
  if (first + WINDOW <= last) pages.push(last);
  return pages;
}

/**
 * Native pager. With a known [total] the row range sits above numbered pages the reader can jump to; a server page
 * with only [hasNext] keeps the compact "Trang n" with previous and next.
 */
export function Pagination({
  page,
  hasNext,
  total,
  size = 20,
  onPage,
  disabled = false,
  label,
}: Pick<PaginationProps, 'page' | 'hasNext' | 'onPage' | 'disabled' | 'label' | 'total'> & { size?: number }) {
  const t = useUiText();
  const next = total === undefined ? hasNext : (page + 1) * size < total;
  if ((page === 0 && !next) || total === 0) return null;
  const buttonSize = { width: 36, minWidth: 36, height: 36, minHeight: 36, padding: 0, hitSlop: 4 } as const;
  const pageButton = (target: number) => (
    <Button
      key={target}
      {...buttonSize}
      intent={target === page ? 'primary' : 'outline'}
      iconOnly
      fontSize={13}
      accessibilityLabel={t('Trang {0}', target + 1)}
      accessibilityState={{ selected: target === page }}
      disabled={disabled}
      onPress={() => onPage(target)}
    >
      <Text fontSize={13} color={target === page ? '$primaryForeground' : '$actionTextThemed'}>
        {target + 1}
      </Text>
    </Button>
  );
  const controls = (numbers: Array<number | 'gap'>) => (
    <XStack alignItems="center" gap={8}>
      <Button
        {...buttonSize}
        intent="outline"
        iconOnly
        accessibilityLabel={t('Trang trước')}
        disabled={disabled || page === 0}
        onPress={() => onPage(page - 1)}
      >
        <ChevronLeft size={16} color="$actionTextThemed" />
      </Button>
      {numbers.map((item) =>
        item === 'gap' ? (
          <Text key="gap" fontSize={13} color="$muted" aria-hidden>
            …
          </Text>
        ) : (
          pageButton(item)
        ),
      )}
      <Button
        {...buttonSize}
        intent="outline"
        iconOnly
        accessibilityLabel={t('Trang sau')}
        disabled={disabled || !next}
        onPress={() => onPage(page + 1)}
      >
        <ChevronRight size={16} color="$actionTextThemed" />
      </Button>
    </XStack>
  );
  if (total === undefined)
    return (
      <XStack
        alignItems="center"
        justifyContent="space-between"
        gap={12}
        paddingVertical={4}
        accessibilityLabel={label ?? t('Phân trang')}
      >
        <Text fontSize={12} color="$muted" accessibilityLiveRegion="polite">
          {t('Trang {0}', page + 1)}
        </Text>
        {controls([page])}
      </XStack>
    );
  return (
    <YStack alignItems="center" gap={8} paddingVertical={4} accessibilityLabel={label ?? t('Phân trang')}>
      <Text fontSize={12} color="$muted" accessibilityLiveRegion="polite">
        {t('{0}–{1} trong {2}', page * size + 1, Math.min(total, (page + 1) * size), total)}
      </Text>
      {controls(compactPageWindow(page, Math.ceil(total / size)))}
    </YStack>
  );
}
