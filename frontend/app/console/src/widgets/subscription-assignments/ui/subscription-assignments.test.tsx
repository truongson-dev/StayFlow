vi.mock('@/shared/ui', async () => ({ ConsoleDataTable: (await import('@di/ui')).DataTable }));
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Accommodation } from '@repo/entities/property';
import type { OwnerSubscription, SubscriptionPlan } from '@repo/entities/subscription';
import { createHttpClient } from '@repo/shared/api';
const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  mutate: vi.fn(),
  queries: {} as Record<string, unknown>,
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
  useQuery: (options: { queryKey: unknown[] }) => ({
    data: state.queries[options.queryKey.includes('property') ? 'hotels' : 'subscriptions'],
    isPending: false,
    isError: false,
  }),
  useMutation: () => ({ mutate: state.mutate, isPending: false, error: null }),
}));
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    [
      'Button',
      'Checkbox',
      'Field',
      'FieldGroup',
      'FormGrid',
      'Label',
      'LoadFailedState',
      'RadioChoice',
      'Text',
      'ToastNotice',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
  // Renders every cell, so a test reaches each row's action.
  DataTable: ({ rows, columns }: { rows: unknown[]; columns: { render: (row: unknown) => unknown }[] }) =>
    rows.flatMap((row) => columns.map((column) => ({ type: 'Cell', props: { children: column.render(row) } }))),
  // The real model drives the press; the form element keeps its props so a test reads `form` and `onSubmit`.
  Form: Object.assign((props: object) => ({ type: 'Form', props }), { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({
  DesktopOverlay: 'DesktopOverlay',
  DesktopOverlayClose: 'DesktopOverlayClose',
  SelectField: 'SelectField',
  StepperField: 'StepperField',
  useDraftChanges: () => false,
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
vi.mock('@/shared/lib', () => ({ requestError: String, formatDateTime: (instant: string) => `at ${instant}` }));
import { SubscriptionAssignments } from './subscription-assignments';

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
const plan = {
  code: 'PRO',
  kind: 'COMBO',
  name: 'Pro',
  available: true,
  propertyLimit: 3,
  roomLimit: 30,
  staffLimit: 10,
  componentCodes: [],
  permissionCodes: ['booking.booking.read'],
  prices: [],
} as unknown as SubscriptionPlan;
const hotels = [
  { id: 'hotel', name: 'Song Han', ownerId: 'owner', owner: { name: 'An' } },
  { id: 'annex', name: 'Song Han 2', ownerId: 'owner', owner: { name: 'An' } },
] as unknown as Accommodation[];
const subscription = {
  id: 'subscription',
  ownerId: 'owner',
  planCode: 'PRO',
  optionCodes: [],
  optionQuantities: {},
  revision: '1',
  accommodationIds: ['hotel'],
  months: 1,
  configured: false,
  startsAt: '2026-10-01T00:00:00Z',
  expiresAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
  contractPropertyLimit: null,
  contractRoomLimit: null,
  contractStaffLimit: null,
} as unknown as OwnerSubscription;
const render = () => {
  state.cursor = 0;
  return nodes(
    SubscriptionAssignments({
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'admin',
      getScope: () => 'admin',
      plans: [plan],
    }),
  );
};
type FormModel = {
  submit: (onValid: () => void) => void;
  error: (field: string) => string | undefined;
  scope: { register: (name: string, handle: { focus: () => void }) => void };
};
const open = (label: string) => {
  const link = render().find((node) => node.type === 'Button' && text([node]).includes(label))!;
  (link.props.onPress as () => void)();
  return render();
};
const save = (tree: Node[]) => tree.find((node) => node.type === 'FormSubmit')!;
const root = (tree: Node[]) => tree.find((node) => node.type === 'Form')!;
const model = (tree = render()) => root(tree).props.form as FormModel;
const field = (tree: Node[], name: string) => tree.find((node) => node.type === 'Field' && node.props.name === name)!;
const select = (name: string, value: string) => {
  const control = (field(render(), name).props.children as (control: object) => Node)({ id: name, invalid: false });
  (control.props.onValueChange as (value: string) => void)(value);
};
const tick = (id: string, checked: boolean) => {
  const box = render().find((node) => node.type === 'Checkbox' && node.props.id === `coverage-${id}`)!;
  (box.props.onCheckedChange as (checked: boolean) => void)(checked);
};
// Form.Submit runs the form's submit with the editor's handler; a locked action is never pressed.
const press = (tree = render()) => {
  if (save(tree).props.disabled) return;
  model(tree).submit(root(tree).props.onSubmit as () => void);
};

beforeEach(() => {
  state.hooks = [];
  state.mutate.mockClear();
  state.queries = { hotels, subscriptions: [subscription] };
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('keeps the save action pressable on an empty assignment; the press shows each problem on its field and sends nothing', async () => {
  state.queries.subscriptions = [];
  const tree = open('Gán gói');
  expect(text(tree)).toContain('Lưu gói');
  expect(save(tree).props.disabled).toBeFalsy();
  expect(model(tree).error('owner')).toBeUndefined();

  const focus = vi.fn();
  model(tree).scope.register('owner', { focus });
  press(tree);
  expect(state.mutate).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(focus).toHaveBeenCalledOnce());
  expect(model().error('owner')).toBe('Chọn chủ cơ sở.');
  expect(model().error('planCode')).toBe('Chọn gói để gán.');

  // After the first attempt the problems follow each edit, the owner's hotels appear and a hotel is still needed.
  select('owner', 'owner');
  expect(model().error('owner')).toBeUndefined();
  expect(model().error('accommodationIds')).toBe('Chọn ít nhất một cơ sở dùng chung gói.');
  select('planCode', 'PRO');
  press();
  expect(state.mutate).not.toHaveBeenCalled();
  tick('annex', true);
  expect(model().error('accommodationIds')).toBeUndefined();
  press();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({
      planCode: 'PRO',
      accommodationIds: ['annex'],
      months: 1,
      subscriptionId: null,
    }),
    expect.any(Object),
  );
});

it('keeps the save action pressable on a plan whose last hotel was unticked and names the coverage field', () => {
  const tree = open('Đổi / gia hạn');
  expect(text(tree)).toContain('Hết hạn hiện tại: {0}'.replace('{0}', 'at 2026-11-01T00:00:00Z'));
  expect(save(tree).props.disabled).toBeFalsy();
  tick('hotel', false);
  expect(save(render()).props.disabled).toBeFalsy();
  press();
  expect(state.mutate).not.toHaveBeenCalled();
  expect(model().error('accommodationIds')).toBe('Chọn ít nhất một cơ sở dùng chung gói.');
  tick('hotel', true);
  press();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ subscriptionId: 'subscription', expectedRevision: '1', months: 1 }),
    expect.any(Object),
  );
});

it('an Owner holds one plan: choosing it loads that plan and a second hotel joins it instead of starting another', () => {
  open('Gán gói');
  select('owner', 'owner');
  select('planCode', 'PRO');
  expect(render().find((node) => node.type === 'Checkbox' && node.props.id === 'coverage-hotel')!.props.checked).toBe(
    true,
  );
  tick('annex', true);
  press();
  expect(state.mutate).toHaveBeenCalledOnce();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({
      subscriptionId: 'subscription',
      expectedRevision: '1',
      accommodationIds: ['hotel', 'annex'],
    }),
    expect.any(Object),
  );
});

it.each(['TRIAL', 'BASE'])('lets Admin replace configured %s with an assigned plan', (planCode) => {
  state.queries.subscriptions = [{ ...subscription, planCode, configured: true }];
  open('Đổi / gia hạn');
  select('planCode', 'PRO');
  press();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({
      subscriptionId: subscription.id,
      expectedRevision: subscription.revision,
      planCode: 'PRO',
    }),
    expect.any(Object),
  );
});
