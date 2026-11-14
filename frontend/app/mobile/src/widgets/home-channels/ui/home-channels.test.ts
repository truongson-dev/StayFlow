import type * as ReactModule from 'react';
import { describe, expect, it, vi } from 'vitest';

const channel = { id: 'one', name: 'Lễ tân', taskId: null, checkoutReservationId: null, active: true, voiceOpen: true };
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useEffect: () => undefined,
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}));
vi.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: () => ({
    data: { pages: [{ items: [channel] }] },
    isPending: false,
    isError: false,
    isSuccess: true,
    isFetching: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
  }),
  useQuery: () => ({ data: { count: 2 }, isPending: false, isError: false }),
}));
vi.mock('@repo/entities/conversation', async (original) => ({
  ...(await original<object>()),
  channelFeedQueryOptions: () => ({}),
}));
vi.mock('@repo/entities/voice-session', () => ({ voiceParticipantsQueryOptions: () => ({}) }));
vi.mock('@di/ui', () => ({
  ToastNotice: 'ToastNotice',
  Button: 'Button',
  Card: 'Card',
  ChevronRight: 'ChevronRight',
  EmptyState: 'EmptyState',
  LoadFailedState: 'LoadFailedState',
  LoadingSkeleton: 'LoadingSkeleton',
  Stack: 'Stack',
  SvgAsset: 'SvgAsset',
  Text: 'Text',
  XStack: 'XStack',
  mobileCommunicationChannelAsset: {},
}));
vi.mock('../../../shared/lib', () => ({
  mobileDarkCardFrame: {},
  useMobileText: () => ({ t: (key: string, ...args: unknown[]) => key.replace('{0}', String(args[0])) }),
}));
import { HomeChannels } from './home-channels';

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
function texts(node: unknown): string[] {
  return collect(node)
    .flatMap((element) => (Array.isArray(element.props?.children) ? element.props.children : [element.props?.children]))
    .filter((child): child is string => typeof child === 'string');
}

/** What the row of the channel says about the voice, for a voice in the given phase. */
function status(phase: string) {
  const voice = { store: { subscribe: vi.fn(), getState: () => ({ phase }) } };
  const list = HomeChannels({
    dependencies: { client: {} as never, sessionScope: 'scope', accommodationId: 'hotel' },
    foreground: true,
    canReadParticipants: true,
    activeChannel: channel as never,
    voice: voice as never,
    busy: false,
    onOpen: vi.fn(),
    onAll: vi.fn(),
  }) as unknown as Element;
  const row = collect(list).find((element) => typeof element.type === 'function');
  const rendered = (row?.type as (props: unknown) => unknown)(row?.props);
  return texts(rendered).filter((text) =>
    ['Đã kết nối', 'Đang nối…', 'Cần cấp quyền', 'Đang mở', 'Đã đóng'].includes(text),
  );
}

describe('the voice status on a channel row', () => {
  it.each(['joining', 'reconnecting'])('says it is connecting while the phase is %s', (phase) => {
    expect(status(phase)).toEqual(['Đang nối…']);
  });

  it('says a permission is needed, not that it is connecting, while the join waits for the user', () => {
    expect(status('permission')).toEqual(['Cần cấp quyền']);
  });

  it('says it is connected, and otherwise whether the walkie-talkie is open', () => {
    expect(status('connected')).toEqual(['Đã kết nối']);
    expect(status('idle')).toEqual(['Đang mở']);
  });
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
