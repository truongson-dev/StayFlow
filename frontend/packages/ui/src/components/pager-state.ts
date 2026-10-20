import { useEffect, useState } from 'react';

export interface PaginationProps {
  /** Zero-based page shown. */
  page: number;
  /** Rows per page. */
  size: number;
  /** All rows, when known: the range reads "1–10 trong 70" and every page gets a number. */
  total?: number;
  /** A server page without a total: whether a next page exists. Pages then read "Trang n" with previous and next. */
  hasNext?: boolean;
  onPage: (page: number) => void;
  /** Page sizes offered with `onSize`; the select is shown only with both. */
  sizes?: readonly number[];
  onSize?: (size: number) => void;
  /** When the list was last loaded, as the time of day the caller formats in its own time zone; shown after the controls. */
  updatedAt?: string;
  /** Holds every control while a page is loading, so a press never skips a page. */
  disabled?: boolean;
  /** The navigation's accessible name, "Phân trang" by default. */
  label?: string;
  /** Hide the duplicate page summary when the numbered controls are sufficient. */
  showRange?: boolean;
  /** Narrow inbox panels show only the current page and a compact footer. */
  compact?: boolean;
  onRefresh?: () => void;
}

export const PAGE_SIZE = 10;
/** The page sizes a list offers when its reader may choose one: `<Pagination sizes={PAGE_SIZES} onSize={…} />`. */
export const PAGE_SIZES = [10, 20, 50] as const;

/**
 * Client-side page state over an already-loaded list. Purely presentational:
 * it slices what the page has, and snaps back to the first page whenever the
 * underlying list changes (search, filters, refetch). `startAt` is the index of the item a link opened the list on:
 * the first page then is the one that holds it.
 */
export function usePagination<T>(items: readonly T[], size = PAGE_SIZE, resetKey: unknown = items, startAt = 0) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  useEffect(() => {
    setPage(Math.floor(Math.max(0, startAt) / size));
  }, [resetKey, startAt]);
  const current = Math.min(page, pageCount - 1);
  return {
    page: current,
    pageCount,
    size,
    total: items.length,
    rows: items.slice(current * size, current * size + size),
    setPage: (next: number) => setPage(Math.max(0, Math.min(pageCount - 1, next))),
  };
}
