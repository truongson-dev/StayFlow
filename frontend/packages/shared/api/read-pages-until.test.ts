import { beforeEach, describe, expect, it, vi } from 'vitest';

const effects = vi.hoisted(() => ({ pending: [] as Array<() => void> }));
vi.mock('react', () => ({ useEffect: (effect: () => void) => effects.pending.push(effect) }));
import { useReadPagesUntil, type PagedQuery } from './read-pages-until';

const fetchNextPage = vi.fn();
const query = (state: Partial<PagedQuery> = {}): PagedQuery => ({
  hasNextPage: true,
  isFetching: false,
  isError: false,
  fetchNextPage,
  ...state,
});
/** One render of the screen: the hook's value, then its effect as React runs it after the render. */
const render = (state: Partial<PagedQuery>, enough: boolean) => {
  effects.pending = [];
  const reading = useReadPagesUntil(query(state), enough);
  effects.pending.forEach((effect) => effect());
  return reading;
};

describe('useReadPagesUntil', () => {
  beforeEach(() => fetchNextPage.mockClear());

  it('reads the next page while what the screen wants is missing, and says it is still reading', () => {
    expect(render({}, false)).toBe(true);
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it('stops as soon as enough has been found', () => {
    expect(render({}, true)).toBe(false);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('stops at the last page: nothing is being read any more, so the screen may say nothing matches', () => {
    expect(render({ hasNextPage: false }, false)).toBe(false);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('reads one page at a time: no second read while one is running, yet it still counts as reading', () => {
    expect(render({ isFetching: true }, false)).toBe(true);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('does not retry a failed read by itself, so a failure cannot become a request storm', () => {
    expect(render({ isError: true }, false)).toBe(false);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });
});
