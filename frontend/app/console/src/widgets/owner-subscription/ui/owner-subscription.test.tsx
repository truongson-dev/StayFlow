import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Accommodation } from '@repo/entities/property';
import type { OwnerSubscription, SubscriptionPlan } from '@repo/entities/subscription';
import { createHttpClient } from '@repo/shared/api';
const state = vi.hoisted(() => ({
  hotels: { data: undefined as unknown, isPending: false, isError: false },
  configuration: { data: undefined as unknown, isPending: false, isError: false },
  refetch: vi.fn(),
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: (options: { queryKey: unknown[] }) =>
    options.queryKey[0] === 'property'
      ? { ...state.hotels, refetch: state.refetch }
      : { ...state.configuration, refetch: state.refetch },
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'Building',
      'Button',
      'Check',
      'Info',
      'Layers',
      'LoadFailedState',
      'Package',
      'SlidersHorizontal',
      'StatusPill',
      'Text',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) =>
      values.reduce<string>((text, v, i) => text.replace(`{${i}}`, String(v)), key),
    message: (value: { key: string; values?: readonly unknown[] }) =>
      (value.values ?? []).reduce<string>((text, v, i) => text.replace(`{${i}}`, String(v)), value.key),
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', () => ({
  formatDate: (instant: string) => `d ${instant.slice(0, 10)}`,
  formatDateTime: (instant: string) => `at ${instant.slice(0, 10)}`,
}));
import { OwnerSubscription as OwnerSubscriptionView } from './owner-subscription';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? typeof (value as Node).type === 'function'
        ? nodes(((value as Node).type as (props: unknown) => unknown)((value as Node).props))
        : [value as Node, ...nodes((value as Node).props.children)]
      : [];
const text = (view: Node[]) =>
  view.flatMap((node) => [node.props.children].flat()).filter((child): child is string => typeof child === 'string');
const plan = (code: string, extra: Partial<SubscriptionPlan> = {}) =>
  ({
    code,
    kind: 'COMBO',
    name: code,
    available: true,
    componentCodes: [],
    propertyLimit: null,
    roomLimit: null,
    staffLimit: null,
    ...extra,
  }) as unknown as SubscriptionPlan;
const catalog = [
  plan('BASE', { kind: 'BASE', name: 'Nền tảng' }),
  plan('TRIAL', { name: 'Dùng thử' }),
  plan('FEATURE_CHAT', { kind: 'FEATURE', name: 'Chat' }),
];
const hotel = (id: string, name: string) => ({ id, name }) as Accommodation;
const subscription = (extra: Partial<OwnerSubscription> = {}) =>
  ({
    id: 'sub',
    planCode: 'BASE',
    accommodationIds: ['h1'],
    months: 1,
    optionCodes: [],
    optionQuantities: {},
    agreedAmount: 570000,
    startsAt: '2026-10-15T08:05:00Z',
    expiresAt: '2026-11-15T08:05:00Z',
    effectivePropertyLimit: 2,
    effectiveRoomLimit: 50,
    effectiveStaffLimit: null,
    contractPropertyLimit: null,
    contractRoomLimit: null,
    contractStaffLimit: null,
    ...extra,
  }) as unknown as OwnerSubscription;
const onChangePlan = vi.fn();
const render = () =>
  nodes(
    OwnerSubscriptionView({
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'scope',
      plans: catalog,
      onChangePlan,
    }),
  );
const load = (
  subscriptions: OwnerSubscription[],
  usage = [{ accommodationId: 'h1', rooms: 30, staff: 10 }],
  hotels = [hotel('h1', 'Song Han')],
) => {
  state.hotels = { data: hotels, isPending: false, isError: false };
  state.configuration = { data: { subscriptions, usage }, isPending: false, isError: false };
};
const bars = (view: Node[]) =>
  view
    .filter((node) => node.type === 'YStack' && node.props.height === 8 && node.props.width)
    .map((node) => [node.props.width, node.props.backgroundColor]);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-31T08:05:00Z'));
  vi.stubGlobal('React', React);
  onChangePlan.mockClear();
  state.refetch.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows the plan with its term, days left, duration, agreed amount and a button to change it', () => {
  load([subscription({ optionCodes: ['FEATURE_CHAT'] })]);
  const view = render();
  expect(text(view)).toEqual(
    expect.arrayContaining([
      'Tùy chỉnh',
      'Đang dùng',
      'd 2026-10-15 – d 2026-11-15',
      'at 2026-11-15 (còn 15 ngày)',
      '1 tháng',
      expect.stringContaining('570.000'),
      'Mua thêm',
      'Chat',
    ]),
  );
  const button = view.find((node) => node.type === 'Button' && text([node]).includes('Đổi hoặc gia hạn gói'))!;
  (button.props.onPress as () => void)();
  expect(onChangePlan).toHaveBeenCalledOnce();
});

it('omits the agreed amount and the add-ons row when there are none', () => {
  load([subscription({ agreedAmount: null })]);
  expect(text(render())).not.toContain('Số tiền thỏa thuận');
  expect(text(render())).not.toContain('Mua thêm');
});

it('names the plan through the shared label: custom, trial by catalog name, or removed from the catalog', () => {
  load([subscription({ planCode: 'TRIAL' })]);
  expect(text(render())).toContain('Dùng thử');
  load([subscription({ planCode: 'GONE' })]);
  expect(text(render())).toContain('Gói không còn trong danh mục');
});

it('marks an ended plan as expired and keeps the button that changes it', () => {
  load([subscription({ expiresAt: '2026-10-20T08:05:00Z' })]);
  const view = render();
  expect(text(view)).toEqual(expect.arrayContaining(['Đã hết hạn lúc at 2026-10-20', 'at 2026-10-20']));
  const pill = view.find((node) => node.type === 'StatusPill')!;
  expect(text([pill])).toEqual(['Đã hết hạn lúc at 2026-10-20']);
  expect(pill.props.tone).toBe('danger');
  expect(view.some((node) => node.type === 'Button' && text([node]).includes('Đổi hoặc gia hạn gói'))).toBe(true);
});

it('shows used, limit, remaining and a teal bar under the limit; no limit means a dash and no bar', () => {
  load([subscription()]);
  const view = render();
  // Rooms: 30 of 50 used, 20 left. Staff has no recorded limit: dash for limit and remainder, no bar.
  expect(bars(view)).toContainEqual(['60%', '$primary']);
  expect(bars(view).filter(([, colour]) => colour === '$desktopCautionBorder')).toEqual([]);
  expect(text(view).filter((cell) => cell === '—')).toHaveLength(2);
  expect(text(view)).toEqual(expect.arrayContaining(['30', '50', '20', '10']));
});

it('turns the bar amber at the limit and leaves nothing remaining once over it', () => {
  load([subscription({ effectiveRoomLimit: 30, effectiveStaffLimit: 4 })]);
  expect(bars(render())).toEqual(expect.arrayContaining([['100%', '$desktopCautionBorder']]));
  const view = render();
  // Staff 10 of 4 is over: full bar, remainder 0.
  expect(bars(view).filter(([, colour]) => colour === '$desktopCautionBorder')).toHaveLength(2);
  expect(text(view)).toContain('0');
});

it('lists the covered hotels with their own rooms and staff and flags a hotel that is gone', () => {
  load(
    [subscription({ accommodationIds: ['h1', 'gone'] })],
    [{ accommodationId: 'h1', rooms: 30, staff: 10 }],
    [hotel('h1', 'Song Han')],
  );
  const view = render();
  expect(text(view)).toEqual(expect.arrayContaining(['Song Han', 'Cơ sở không còn khả dụng']));
  expect(text(view).filter((cell) => cell.startsWith('Cơ sở chưa được gán gói'))).toEqual([]);
});

it('names the hotels no plan covers, with who can help, only when there are any', () => {
  load([subscription()], undefined, [hotel('h1', 'Song Han'), hotel('h2', 'Hoi An')]);
  expect(text(render())).toContain(
    'Cơ sở chưa được gán gói: Hoi An. Liên hệ Agency hoặc StayFlow để được hỗ trợ về gói.',
  );
  load([subscription()]);
  expect(render().some((node) => node.type === 'Info')).toBe(false);
});

it('without a plan offers choosing one and lists every hotel as uncovered', () => {
  load([], [], [hotel('h1', 'Song Han'), hotel('h2', 'Hoi An')]);
  const view = render();
  expect(text(view)).toEqual(
    expect.arrayContaining([
      'Chưa có gói sử dụng. Vào Chọn gói để gửi yêu cầu qua Agency.',
      'Cơ sở chưa được gán gói: Song Han, Hoi An. Liên hệ Agency hoặc StayFlow để được hỗ trợ về gói.',
    ]),
  );
  (view.find((node) => node.type === 'Button' && text([node]).includes('Chọn gói'))!.props.onPress as () => void)();
  expect(onChangePlan).toHaveBeenCalledOnce();
});

it('lists the plan features from the catalog', () => {
  load([subscription({ optionCodes: ['FEATURE_CHAT'] })]);
  expect(text(render())).toEqual(expect.arrayContaining(['Tính năng trong gói', 'Nền tảng', 'Chat']));
});

it('says it is loading, and offers a retry when the plan cannot be loaded', () => {
  state.hotels = { data: undefined, isPending: true, isError: false };
  expect(text(render())).toEqual(['Đang tải…']);
  state.hotels = { data: [hotel('h1', 'Song Han')], isPending: false, isError: false };
  state.configuration = { data: undefined, isPending: false, isError: true };
  const failed = render().find((node) => node.type === 'LoadFailedState')!;
  expect(failed.props.message).toBe('Chưa tải được gói đang dùng.');
  (failed.props.onRetry as () => void)();
  expect(state.refetch).toHaveBeenCalled();
});

it('puts the status pill beside the plan name and keeps the change button at the far end', () => {
  load([subscription()]);
  const view = render();
  const header = view.filter((node) =>
    [node.props.children].flat().some((child) => (child as Node | undefined)?.props?.role === 'heading'),
  )[0]!;
  const beside = nodes(header.props.children).map((node) => node.type);
  expect(beside).toContain('StatusPill');
  expect(beside).not.toContain('Button');
});
