vi.mock('@/shared/ui', async () => ({ ConsoleDataTable: (await import('@di/ui')).DataTable }));
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SubscriptionRequest } from '@repo/entities/subscription';
import { createHttpClient } from '@repo/shared/api';
const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  selected: undefined as SubscriptionRequest | undefined,
  selectedError: false,
  selectedPending: false,
  cursor: 0,
  hooks: [] as unknown[],
  mutate: vi.fn(),
}));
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
  useQuery: (options: { queryKey: readonly unknown[] }) =>
    options.queryKey.includes('request')
      ? {
          data: state.selected,
          isPending: state.selectedPending,
          isError: state.selectedError,
        }
      : {
          data: [
            { id: 'hotel', name: 'Song Han' },
            { id: 'second', name: 'An Nhien' },
          ],
          isPending: false,
          isError: false,
        },
  useInfiniteQuery: () => ({
    data: { pages: [{ items: state.rows }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
  }),
  useMutation: () => ({ isPending: false, isError: false, error: null, mutate: state.mutate }),
}));
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    [
      'Building',
      'Button',
      'Field',
      'Input',
      'LoadFailedState',
      'MoneyInput',
      'StageSteps',
      'StatusPill',
      'Text',
      'ToastNotice',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
  // Renders every cell, so the test reads each row's steps.
  DataTable: ({ rows, columns }: { rows: unknown[]; columns: { render: (row: unknown) => unknown }[] }) =>
    rows.flatMap((row) => columns.map((column) => ({ type: 'Cell', props: { children: column.render(row) } }))),
  // The real model drives the press; the form element keeps its props so a test reads `form` and `onSubmit`.
  Form: Object.assign((props: object) => ({ type: 'Form', props }), { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({
  SelectField: 'SelectField',
  DesktopOverlay: 'DesktopOverlay',
  DesktopOverlayClose: 'DesktopOverlayClose',
}));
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
import { SubscriptionRequests } from './subscription-requests';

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
    ownerId: 'owner',
    agencyId: 'agency',
    accommodationIds: ['hotel'],
    subscriptionId: null,
    operation: 'RENEW',
    planCode: 'PRO',
    optionCodes: [],
    months: 3,
    quotedAmount: 1170000,
    status,
    revision: 'r1',
    createdAt: '2026-10-29T01:00:00Z',
    updatedAt: '2026-10-29T01:00:00Z',
    forwardedAt: null,
    forwardNote: null,
    decidedAt: null,
    rejectReason: null,
    agreedAmount: null,
    ...extra,
  }) as SubscriptionRequest;
const render = (
  actorType: 'OWNER' | 'AGENCY' | 'ADMIN',
  extra: { requestId?: string; onShowAll?: () => void } = {},
) => {
  state.cursor = 0;
  return nodes(
    SubscriptionRequests({
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'scope',
      getScope: () => 'scope',
      plans: [],
      actorType,
      ...extra,
    }),
  );
};
const steps = (view: Node[]) =>
  view.filter((node) => node.type === 'Button' && node.props.intent === 'link').flatMap((node) => text([node]));
beforeEach(() => {
  state.hooks = [];
  state.selected = undefined;
  state.selectedError = false;
  state.selectedPending = false;
  state.mutate.mockClear();
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('offers each party only its own step on a request', () => {
  state.rows = [request('PENDING_AGENCY')];
  expect(steps(render('OWNER'))).toEqual(['Rút yêu cầu']);
  expect(steps(render('AGENCY'))).toEqual(['Chuyển StayFlow', 'Từ chối']);
  expect(steps(render('ADMIN'))).toEqual([]);
  state.rows = [request('FORWARDED_TO_ADMIN', { forwardedAt: '2026-10-29T02:00:00Z', forwardNote: 'Paid in cash' })];
  expect(steps(render('OWNER'))).toEqual([]);
  expect(steps(render('AGENCY'))).toEqual([]);
  expect(steps(render('ADMIN'))).toEqual(['Kích hoạt', 'Từ chối']);
  state.rows = [request('ACTIVATED', { agreedAmount: 1000000 })];
  expect(steps(render('ADMIN'))).toEqual([]);
});

const progress = (view: Node[]) =>
  view.filter((node) => node.type === 'StageSteps').map((node) => [node.props.labels, node.props.current]);

it('shows the Owner the review stepper only while a request is open, at the step it waits at', () => {
  const labels = ['Đã gửi', 'Agency duyệt', 'StayFlow kích hoạt'];
  state.rows = [request('PENDING_AGENCY')];
  expect(progress(render('OWNER'))).toEqual([[labels, 2]]);
  state.rows = [request('FORWARDED_TO_ADMIN', { forwardedAt: '2026-10-29T02:00:00Z' })];
  expect(progress(render('OWNER'))).toEqual([[labels, 3]]);
  state.rows = [
    request('ACTIVATED'),
    request('REJECTED', { id: 'rejected' }),
    request('CANCELLED', { id: 'cancelled' }),
  ];
  expect(progress(render('OWNER'))).toEqual([]);
  // Agency and Admin keep the table: no stepper.
  state.rows = [request('PENDING_AGENCY')];
  expect(progress(render('AGENCY'))).toEqual([]);
});

it('names the plan through the shared label: BASE is Tùy chỉnh, a plan missing from the catalog says so', () => {
  state.rows = [request('ACTIVATED', { planCode: 'BASE' }), request('ACTIVATED', { id: 'gone', planCode: 'OLD' })];
  const labels = text(render('OWNER'));
  expect(labels).toEqual(expect.arrayContaining(['Tùy chỉnh', 'Gói không còn trong danh mục']));
  expect(labels).not.toContain('OLD');
});

it('shows the request type, property, status and the Agency note', () => {
  state.rows = [
    request('FORWARDED_TO_ADMIN', { forwardedAt: '2026-10-29T02:00:00Z', forwardNote: 'Paid in cash' }),
    request('REJECTED', {
      id: 'change',
      operation: 'CHANGE',
      months: 1,
      subscriptionId: 'sub',
      decidedAt: '2026-10-29T03:00:00Z',
      rejectReason: 'Wrong property',
    }),
  ];
  const labels = text(render('ADMIN'));
  expect(labels).toEqual(
    expect.arrayContaining([
      'Song Han',
      'Gia hạn {0} tháng'.replace('{0}', '3'),
      'Thay gói hiện tại · {0} tháng'.replace('{0}', '1'),
      'Chờ StayFlow kích hoạt',
      'Đã từ chối',
      'Ghi chú Agency: {0}'.replace('{0}', 'Paid in cash'),
      'Lý do: {0}'.replace('{0}', 'Wrong property'),
    ]),
  );
});

type FormModel = {
  submit: (onValid: () => void) => void;
  error: (field: string) => string | undefined;
  scope: { register: (name: string, handle: { focus: () => void }) => void };
};
const open = (actor: 'AGENCY' | 'ADMIN', label: string) => {
  const link = render(actor).find((node) => node.type === 'Button' && text([node]).includes(label))!;
  (link.props.onPress as () => void)();
  return render(actor);
};
const confirm = (tree: Node[]) => tree.find((node) => node.type === 'FormSubmit')!;
const root = (tree: Node[]) => tree.find((node) => node.type === 'Form')!;
const field = (tree: Node[], name: string) => tree.find((node) => node.type === 'Field' && node.props.name === name)!;
const type = (tree: Node[], name: string, value: string) => {
  const input = (field(tree, name).props.children as (control: object) => Node)({ id: name, invalid: false });
  (input.props.onChangeText as (value: string) => void)(value);
};
// Form.Submit runs the form's submit with the dialog's handler; a locked action is never pressed.
const press = (actor: 'AGENCY' | 'ADMIN', tree = render(actor)) => {
  if (confirm(tree).props.disabled) return;
  (root(tree).props.form as FormModel).submit(root(tree).props.onSubmit as () => void);
};
const error = (actor: 'AGENCY' | 'ADMIN', name: string) => (root(render(actor)).props.form as FormModel).error(name);

it('keeps the reject action pressable without a reason: the press shows the field error, focuses it and sends nothing', async () => {
  state.rows = [request('PENDING_AGENCY')];
  const tree = open('AGENCY', 'Từ chối');
  expect(confirm(tree).props.disabled).toBeFalsy();
  expect(field(tree, 'reason').props.error).toBeUndefined();
  expect(error('AGENCY', 'reason')).toBeUndefined();

  const focus = vi.fn();
  (root(tree).props.form as FormModel).scope.register('reason', { focus });
  press('AGENCY', tree);
  expect(state.mutate).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(focus).toHaveBeenCalledOnce());
  expect(error('AGENCY', 'reason')).toBe('Nhập lý do từ chối, tối đa 500 ký tự.');

  // After the first attempt the error follows each edit.
  type(render('AGENCY'), 'reason', 'Unpaid');
  expect(error('AGENCY', 'reason')).toBeUndefined();
  press('AGENCY');
  expect(state.mutate).toHaveBeenCalledWith(
    { kind: 'reject', requestId: 'PENDING_AGENCY', expectedRevision: 'r1', reason: 'Unpaid' },
    expect.any(Object),
  );
});

it('keeps the activate action pressable with an unreadable amount and refuses it on the amount field', () => {
  state.rows = [request('FORWARDED_TO_ADMIN', { forwardedAt: '2026-10-29T02:00:00Z' })];
  const tree = open('ADMIN', 'Kích hoạt');
  expect(confirm(tree).props.disabled).toBeFalsy();
  type(tree, 'agreedAmount', 'abc');
  press('ADMIN');
  expect(state.mutate).not.toHaveBeenCalled();
  expect(error('ADMIN', 'agreedAmount')).toBe('Nhập số tiền nguyên, không âm (VND).');

  type(render('ADMIN'), 'agreedAmount', '1.000.000');
  press('ADMIN');
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'activate', agreedAmount: 1000000 }),
    expect.any(Object),
  );
});

it("gives the Owner's list one hotel tile per hotel and right-aligns the quote", () => {
  state.rows = [request('PENDING_AGENCY', { accommodationIds: ['hotel', 'second'] })];
  const view = render('OWNER');
  expect(view.filter((node) => node.type === 'Building')).toHaveLength(2);
  expect(text(view)).toEqual(expect.arrayContaining(['Song Han', 'An Nhien']));
  expect(view.find((node) => node.props.textAlign === 'right' && node.props.children === 'Báo giá')).toBeTruthy();
});

it('filters by status with the popover select the rest of the Console uses', () => {
  state.rows = [request('PENDING_AGENCY')];
  const select = render('OWNER').find((node) => node.type === 'SelectField');
  expect(select?.props.appearance).toBe('popover');
});

it('opens an older request directly without depending on the list page and uses its current status', () => {
  state.rows = [request('PENDING_AGENCY', { id: 'newer' })];
  state.selected = request('CANCELLED', { id: 'older', decidedAt: '2026-10-29T03:00:00Z' });
  const onShowAll = vi.fn();
  const view = render('AGENCY', { requestId: 'older', onShowAll });
  expect(text(view)).toContain('Đã rút');
  expect(steps(view)).not.toContain('Chuyển StayFlow');
  expect(view.some((node) => node.type === 'SelectField')).toBe(false);
  (
    view.find((node) => node.type === 'Button' && text([node]).includes('Xem tất cả yêu cầu'))!.props
      .onPress as () => void
  )();
  expect(onShowAll).toHaveBeenCalledOnce();
});

it('shows a load failure rather than another request when a notification target is inaccessible', () => {
  state.rows = [request('PENDING_AGENCY')];
  state.selectedError = true;
  const view = render('AGENCY', { requestId: 'missing' });
  expect(view.some((node) => node.type === 'LoadFailedState')).toBe(true);
  expect(steps(view)).toEqual([]);
});
