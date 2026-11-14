import type * as ReactModule from 'react';
import type * as ReactQueryModule from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; name: string; taskId: string | null; checkoutReservationId: string | null };
const feed = vi.hoisted(() => ({
  pages: [] as Array<{ items: Row[] }>,
  loaded: 1,
  failed: false,
  fetchNextPage: () => undefined as unknown,
  effects: [] as Array<() => void>,
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useMemo: (factory: () => unknown) => factory(),
  useEffect: (effect: () => void) => feed.effects.push(effect),
}));
vi.mock('react-native', () => ({
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Pressable: 'Pressable',
  RefreshControl: 'RefreshControl',
  ScrollView: 'ScrollView',
}));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactQueryModule>()),
  useInfiniteQuery: () => ({
    data: { pages: feed.pages.slice(0, feed.loaded) },
    error: feed.failed ? new Error('network') : null,
    isPending: false,
    isSuccess: !feed.failed,
    isError: feed.failed,
    isRefetching: false,
    isFetching: false,
    isFetchingNextPage: false,
    hasNextPage: feed.loaded < feed.pages.length,
    fetchNextPage: () => feed.fetchNextPage(),
    refetch: vi.fn(),
  }),
}));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'ToastNotice',
      'Button',
      'ChevronRight',
      'InteractionRow',
      'LoadFailedState',
      'LoadingSkeleton',
      'Stack',
      'SvgAsset',
      'Text',
      'EmptyState',
    ].map((name) => [name, name]),
  ),
  mobileRadioAsset: {},
}));
vi.mock('../../../shared/lib', () => ({
  useMobileText: () => ({
    t: (key: string, ...args: unknown[]) => key.replace('{0}', String(args[0])),
    errorText: (error: unknown) => String(error),
  }),
}));
import { ChannelsPage } from './channels-page';

type Element = { type: unknown; props: Record<string, unknown> };
function collect(node: unknown, found: Element[] = []): Element[] {
  if (Array.isArray(node)) node.forEach((child) => collect(child, found));
  else if (typeof node === 'object' && node !== null) {
    const element = node as Element;
    found.push(element);
    collect(element.props?.children, found);
  }
  return found;
}
const room = (id: string): Row => ({ id, name: `Phòng ${id}`, taskId: null, checkoutReservationId: null });
const taskChat = (id: string): Row => ({
  id,
  name: `Công việc ${id}`,
  taskId: `task-${id}`,
  checkoutReservationId: null,
});
const checkoutChat = (id: string): Row => ({
  id,
  name: `Trả phòng ${id}`,
  taskId: null,
  checkoutReservationId: `reservation-${id}`,
});

/** One render of the picker followed by the effects React runs after it, as a user sees it. */
function render() {
  feed.effects = [];
  const tree = ChannelsPage({
    dependencies: { sessionScope: 'scope', accommodationId: 'hotel' } as unknown as Parameters<
      typeof ChannelsPage
    >[0]['dependencies'],
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onDragMove: vi.fn(),
    onDragEnd: vi.fn(),
    busy: false,
  });
  feed.effects.forEach((effect) => effect());
  const elements = collect(tree);
  const has = (type: string) => elements.some((element) => element.type === type);
  return {
    skeleton: has('LoadingSkeleton'),
    empty: elements.find((element) => element.type === 'EmptyState')?.props.message,
    rows: elements
      .filter((element) => element.type === 'InteractionRow')
      .map((element) => element.props.accessibilityLabel),
    loadMore: has('Button'),
  };
}
const fetchNextPage = vi.fn();

describe('the voice room picker', () => {
  beforeEach(() => {
    feed.loaded = 1;
    feed.failed = false;
    fetchNextPage.mockReset();
    feed.fetchNextPage = () => {
      feed.loaded += 1;
      return fetchNextPage();
    };
  });

  it('keeps loading, never "no room", while the first page holds only task chats and the server has more', () => {
    feed.pages = [{ items: [taskChat('a'), taskChat('b')] }, { items: [taskChat('c'), room('lobby')] }];

    const first = render();
    expect(first).toMatchObject({ skeleton: true, empty: undefined, rows: [], loadMore: false });
    expect(fetchNextPage).toHaveBeenCalledOnce();

    const second = render();
    expect(second).toMatchObject({ skeleton: false, empty: undefined, rows: ['Mở kênh Phòng lobby'] });
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it('says there is no room only after the last page, and reads no page beyond it', () => {
    feed.pages = [{ items: [taskChat('a')] }, { items: [taskChat('b')] }, { items: [taskChat('c')] }];

    expect(render()).toMatchObject({ skeleton: true, empty: undefined });
    expect(render()).toMatchObject({ skeleton: true, empty: undefined });
    const last = render();
    expect(last).toMatchObject({
      skeleton: false,
      empty: 'Chưa có kênh trò chuyện có thể truy cập.',
      rows: [],
      loadMore: false,
    });
    expect(fetchNextPage).toHaveBeenCalledTimes(2);

    render();
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it('stops reading once a room is on screen and offers the rest through "Tải thêm kênh"', () => {
    feed.pages = [{ items: [room('lobby'), taskChat('a')] }, { items: [room('floor')] }];

    expect(render()).toMatchObject({
      skeleton: false,
      empty: undefined,
      rows: ['Mở kênh Phòng lobby'],
      loadMore: true,
    });
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('lists rooms and the guest checkout chats the viewer may read, never a task chat', () => {
    feed.pages = [{ items: [checkoutChat('a'), room('lobby'), taskChat('b')] }];

    expect(render().rows).toEqual(['Mở kênh Trả phòng a', 'Mở kênh Phòng lobby']);
  });

  it('does not read on by itself after a failed read: the toast and its reload action take over', () => {
    feed.pages = [{ items: [taskChat('a')] }, { items: [room('lobby')] }];
    feed.failed = true;

    const view = render();
    expect(view.skeleton).toBe(false);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
