import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('react', () => ({
  useState: (initial: unknown) => {
    state.value ??= initial;
    return [
      state.value,
      (next: unknown) => {
        state.value = typeof next === 'function' ? next(state.value) : next;
      },
    ];
  },
}));
import { useNextInboxPage } from './use-next-inbox-page';
beforeEach(() => {
  state.value = undefined;
});

it('holds a next-page failure through successful resync and tab changes until explicit retry', async () => {
  const fetchPage = vi.fn().mockResolvedValue({ isError: true });
  useNextInboxPage(true, fetchPage).loadNextPage();
  await Promise.resolve();
  expect(useNextInboxPage(true, fetchPage).nextPageFailed).toBe(true);
  expect(useNextInboxPage(false, fetchPage).nextPageFailed).toBe(false);
  // The query may now be successful after SSE refetch; that does not authorize fetching the failed next page.
  fetchPage.mockResolvedValue({ isError: false });
  useNextInboxPage(true, fetchPage).loadNextPage();
  expect(fetchPage).toHaveBeenCalledTimes(1);
  useNextInboxPage(true, fetchPage).retryNextPage();
  await Promise.resolve();
  expect(fetchPage).toHaveBeenCalledTimes(2);
  expect(useNextInboxPage(true, fetchPage).nextPageFailed).toBe(false);
});

it('a failed retry waits again and a rejected request is bounded too', async () => {
  const fetchPage = vi.fn().mockRejectedValue(new Error('offline'));
  useNextInboxPage(false, fetchPage).loadNextPage();
  await Promise.resolve();
  expect(useNextInboxPage(false, fetchPage).nextPageFailed).toBe(true);
  useNextInboxPage(false, fetchPage).retryNextPage();
  await Promise.resolve();
  useNextInboxPage(false, fetchPage).loadNextPage();
  expect(fetchPage).toHaveBeenCalledTimes(2);
  expect(useNextInboxPage(false, fetchPage).nextPageFailed).toBe(true);
});
