import type * as ReactModule from 'react';
import { expect, it, vi } from 'vitest';
const feed = vi.hoisted(() => ({
  isPending: false,
  isFetchingNextPage: false,
  isFetching: false,
  isError: true,
  hasNextPage: false,
  error: new Error('Mất kết nối'),
  data: undefined,
  refetch: vi.fn(),
  fetchNextPage: vi.fn(),
}));
vi.mock('react', async (original) => ({ ...(await original<typeof ReactModule>()), useEffect: vi.fn() }));
vi.mock('react-native', () => ({ ScrollView: 'ScrollView' }));
vi.mock('@tanstack/react-query', () => ({ useInfiniteQuery: () => feed }));
vi.mock('@repo/entities/conversation', () => ({ channelFeedQueryOptions: () => ({}) }));
vi.mock('@di/ui', () => ({
  Button: 'Button',
  LoadFailedState: 'LoadFailedState',
  LoadingSkeleton: 'LoadingSkeleton',
  Stack: 'Stack',
  Text: 'Text',
  ToastNotice: 'ToastNotice',
}));
vi.mock('./channel-conversation', () => ({ ChannelConversation: 'ChannelConversation' }));
vi.mock('../../shared/lib', () => ({
  useMobileText: () => ({ t: (key: string) => key, errorText: (error: Error) => error.message }),
}));
import { TaskConversation } from './task-conversation';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];

it('keeps a failed conversation load explained with one retry after the toast is dismissed (R7-console-02)', () => {
  const tree = nodes(
    TaskConversation({
      taskId: 'task-1',
      runtime: {},
      header: null,
      dependencies: { client: {}, sessionScope: 's', accommodationId: 'h' },
    } as unknown as Parameters<typeof TaskConversation>[0]),
  );
  expect(tree.find((node) => node.type === 'ToastNotice')!.props.children).toBe('Mất kết nối');
  const status = tree.find((node) => node.type === 'LoadFailedState')!;
  expect(status.props.message).toBe('Chưa tải được cuộc trò chuyện.');
  (status.props.onRetry as () => void)();
  expect(feed.refetch).toHaveBeenCalledOnce();
  // The failed state carries the retry; the idle reload button would only repeat it.
  expect(tree.some((node) => node.type === 'Button')).toBe(false);
});

vi.mock('../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
