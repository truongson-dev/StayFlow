import { useEffect } from 'react';

/** The part of a TanStack infinite query that reading further pages needs. */
export interface PagedQuery {
  hasNextPage: boolean;
  isFetching: boolean;
  isError: boolean;
  fetchNextPage: () => unknown;
}

/**
 * Reads the next page of a paged list while `enough` is false, for a screen that keeps only some of the rows a page
 * holds (the channel feed pages over task and checkout chats too, so the first page may hold none it wants). One page
 * at a time, never while a read is running or after a failed one, and never past the server's last page. Returns
 * `reading`: more pages are still being read to find what is missing, so the screen shows loading, not "nothing".
 */
export function useReadPagesUntil(query: PagedQuery, enough: boolean): boolean {
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  const reading = !enough && hasNextPage && !isError;
  useEffect(() => {
    if (reading && !isFetching) void fetchNextPage();
  }, [reading, isFetching, fetchNextPage]);
  return reading;
}
