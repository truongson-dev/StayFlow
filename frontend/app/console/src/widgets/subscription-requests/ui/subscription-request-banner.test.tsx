import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SubscriptionRequest } from '@repo/entities/subscription';
import { createHttpClient } from '@repo/shared/api';
const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], mutate: vi.fn() }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = typeof initial === 'function' ? initial() : initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = typeof next === 'function' ? next(state.hooks[index]) : next;
      },
    ];
  },
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
  useMutation: () => ({ isPending: false, isError: false, error: null, mutate: state.mutate }),
}));
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    [
      'Button',
      'CircleAlert',
      'Clock',
      'Field',
      'Input',
      'MoneyInput',
      'StageSteps',
      'Text',
      'ToastNotice',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
  Form: Object.assign((props: object) => ({ type: 'Form', props }), { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({ DesktopOverlay: 'DesktopOverlay', DesktopOverlayClose: 'DesktopOverlayClose' }));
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
  requestError: String,
  formatDateTime: (instant: string) => `at ${instant}`,
}));
import { SubscriptionRequestBanner } from './subscription-request-banner';

type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? typeof (value as Node).type === 'function'
        ? nodes(((value as Node).type as (props: unknown) => unknown)((value as Node).props))
        : [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
const text = (view: Node[]) =>
  view.flatMap((node) => [node.props.children].flat()).filter((child): child is string => typeof child === 'string');
const request = (status: SubscriptionRequest['status'], extra: Partial<SubscriptionRequest> = {}) =>
  ({
    id: status,
    planCode: 'BASE',
    months: 1,
    status,
    revision: 'r1',
    createdAt: '2026-10-31T08:05:00Z',
    rejectReason: null,
    ...extra,
  }) as SubscriptionRequest;
const onView = vi.fn();
const render = (kind: 'open' | 'rejected', value: SubscriptionRequest) => {
  state.cursor = 0;
  return nodes(
    SubscriptionRequestBanner({
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'scope',
      getScope: () => 'scope',
      state: { kind, request: value },
      plans: [],
      onView,
    }),
  );
};
const button = (view: Node[], label: string) =>
  view.find((node) => node.type === 'Button' && text([node]).includes(label));
beforeEach(() => {
  state.hooks = [];
  onView.mockClear();
  state.mutate.mockClear();
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('waits for the Agency: step 2, view and withdraw', () => {
  const view = render('open', request('PENDING_AGENCY'));
  expect(text(view)).toEqual(
    expect.arrayContaining(['Đang chờ Agency duyệt yêu cầu gói Tùy chỉnh', 'gửi lúc at 2026-10-31T08:05:00Z']),
  );
  expect(view.find((node) => node.type === 'StageSteps')!.props.current).toBe(2);
  (button(view, 'Xem yêu cầu')!.props.onPress as () => void)();
  expect(onView).toHaveBeenCalledOnce();
  expect(button(view, 'Rút yêu cầu')).toBeDefined();
});

it('opens the withdraw confirmation from the banner and closes it again', () => {
  (button(render('open', request('PENDING_AGENCY')), 'Rút yêu cầu')!.props.onPress as () => void)();
  const view = render('open', request('PENDING_AGENCY'));
  const dialog = view.find((node) => node.type === 'DesktopOverlay')!;
  expect(dialog.props.title).toBe('Rút yêu cầu gói');
  (dialog.props.onClose as () => void)();
  expect(render('open', request('PENDING_AGENCY')).some((node) => node.type === 'DesktopOverlay')).toBe(false);
});

it('waits for StayFlow: step 3 and no withdraw', () => {
  const view = render('open', request('FORWARDED_TO_ADMIN'));
  expect(text(view)).toContain('Đang chờ StayFlow kích hoạt yêu cầu gói Tùy chỉnh');
  expect(view.find((node) => node.type === 'StageSteps')!.props.current).toBe(3);
  expect(button(view, 'Xem yêu cầu')).toBeDefined();
  expect(button(view, 'Rút yêu cầu')).toBeUndefined();
});

it('a rejection shows the reason, or the fallback, without progress or withdraw', () => {
  const reasoned = render('rejected', request('REJECTED', { rejectReason: 'Wrong property' }));
  expect(text(reasoned)).toEqual(
    expect.arrayContaining(['Yêu cầu gói Tùy chỉnh đã bị từ chối', 'Lý do: Wrong property']),
  );
  expect(reasoned.some((node) => node.type === 'StageSteps')).toBe(false);
  expect(button(reasoned, 'Rút yêu cầu')).toBeUndefined();
  expect(button(reasoned, 'Xem yêu cầu')).toBeDefined();
  expect(text(render('rejected', request('REJECTED')))).toContain('Bạn có thể chốt lại gói sau khi xem yêu cầu.');
});
