import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Accommodation } from '@repo/entities/property';
import { subscriptionPlanSchema, type OwnerSubscription, type SubscriptionPlan } from '@repo/entities/subscription';
import { createHttpClient } from '@repo/shared/api';
import { subscriptionCapacityError } from '@repo/features/manage-subscription';
const state = vi.hoisted(() => ({
  queries: {} as Record<string, unknown>,
  cursor: 0,
  hooks: [] as unknown[],
  mutationCursor: 0,
  quote: undefined as unknown,
  checkError: null as unknown,
  cacheQuote: vi.fn(),
  cancelQuotes: vi.fn(),
  mutations: [vi.fn(), vi.fn(), vi.fn(), vi.fn()],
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
  useQueryClient: () => ({ cancelQueries: state.cancelQuotes, setQueryData: state.cacheQuote }),
  useQuery: (options: { queryKey: unknown[] }) => ({
    data:
      options.queryKey[2] === 'quote'
        ? state.quote
        : state.queries[String(options.queryKey[0] === 'property' ? 'property' : options.queryKey[2])],
    isPending: false,
    isError: false,
  }),
  // The configurator creates its mutations in this order: quote, apply, submit, reload.
  useMutation: () => {
    const index = state.mutationCursor++ % state.mutations.length;
    return {
      isPending: false,
      data: index === 0 ? state.quote : undefined,
      error: index === 0 ? state.checkError : null,
      reset: vi.fn(),
      mutate: state.mutations[index],
    };
  },
}));
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    [
      'Button',
      'Checkbox',
      'Clock',
      'Field',
      'FieldGroup',
      'FormPanel',
      'InfoCallout',
      'Label',
      'LoadFailedState',
      'StageSteps',
      'RadioCard',
      'StatusPill',
      'SvgAsset',
      'Text',
      'ToastNotice',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
  requestSentAsset: {},
  // The real model drives the press; the form element keeps its props so a test reads `form` and `onSubmit`.
  Form: Object.assign((props: object) => ({ type: 'Form', props }), { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({
  DesktopOverlay: 'DesktopOverlay',
  SelectField: 'SelectField',
  StepperField: 'StepperField',
}));
vi.mock('@/shared/ui', () => ({ ConfirmationDialog: 'ConfirmationDialog' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) =>
      values.reduce<string>((text, v, i) => text.replace(`{${i}}`, String(v)), key),
    message: (value: string | { key: string }) => (typeof value === 'string' ? value : value.key),
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', () => ({
  requestError: String,
  // The real mapping is `serverFieldError`; the Console error copy of the code has its own test in request-error.test.ts.
  serverFieldError: (error: unknown, field: string | undefined, message: (value: string) => string) =>
    error && field ? { field, message: message(String(error)) } : null,
  formatDateTime: (instant: string) => `at ${instant}`,
}));
import { SubscriptionConfigurator } from './subscription-configurator';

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
const hotel = { id: 'hotel', name: 'Song Han', ownerId: 'owner' } as Accommodation;
const base = {
  code: 'BASE',
  kind: 'BASE',
  name: 'Base',
  available: true,
  prices: [],
  componentCodes: [],
  permissionCodes: [],
  propertyLimit: 1,
} as unknown as SubscriptionPlan;
const subscription = {
  id: 'subscription',
  ownerId: 'owner',
  planCode: 'BASE',
  revision: '1',
  accommodationIds: ['hotel'],
  months: 1,
  optionCodes: [],
  optionQuantities: {},
  startsAt: '2026-10-01T00:00:00Z',
  expiresAt: '2026-11-01T00:00:00Z',
} as unknown as OwnerSubscription;
const render = (
  action: 'apply' | 'request' | 'preview',
  extra: { requestOpen?: boolean; onViewRequests?: () => void } = {},
) => {
  state.cursor = 0;
  state.mutationCursor = 0;
  return nodes(
    SubscriptionConfigurator({
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'owner',
      getScope: () => 'owner',
      catalog: [base],
      accommodationId: 'hotel',
      action,
      ...extra,
    }),
  );
};
const plan = (code: string, extra: Partial<SubscriptionPlan> = {}) =>
  subscriptionPlanSchema.parse({
    ...base,
    versionId: code,
    code,
    name: code,
    kind: 'COMBO',
    propertyLimit: 1,
    roomLimit: 50,
    staffLimit: 20,
    prices: [{ months: 1, amount: 399000, currency: 'VND' }],
    ...extra,
  });
const roomCapacity = plan('CAPACITY_ROOMS', { kind: 'CAPACITY', propertyLimit: 0, roomLimit: 10, staffLimit: 0 });
const quoted = {
  token: 'quote-1',
  amount: 348000,
  lines: [{ code: 'BASE', name: 'Base', amount: 299000, quantity: 1 }],
  propertyLimit: 1,
  roomLimit: 30,
  staffLimit: 5,
  optionCodes: ['CAPACITY_ROOMS'],
  optionQuantities: { CAPACITY_ROOMS: 1 },
  capacityViolations: [],
  startsAt: '2026-10-29T00:00:00Z',
  expiresAt: '2026-11-29T00:00:00Z',
  replacedPlan: null,
};
beforeEach(() => {
  state.queries = {
    property: [hotel],
    catalog: [plan('BASE', { kind: 'BASE', roomLimit: 20, staffLimit: 5 }), roomCapacity, plan('PRO')],
    configuration: { subscriptions: [subscription], usage: [{ accommodationId: 'hotel', rooms: 30, staff: 5 }] },
  };
  state.hooks = [];
  state.quote = quoted;
  state.checkError = null;
  state.cancelQuotes.mockReset().mockResolvedValue(undefined);
  state.cacheQuote.mockReset().mockImplementation((_key: unknown, fresh: unknown) => {
    state.quote = fresh;
  });
  state.mutations.forEach((mutate) => mutate.mockReset());
  vi.stubGlobal('React', React);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const root = (view: Node[]) => view.find((node) => node.type === 'Form')!;
const choose = (code: string) => {
  const node = render('request').find((n) => n.type === 'RadioCard' && n.props.label === code)!;
  (node.props.onSelect as () => void)();
};
type FormModel = {
  submit: (onValid: () => void) => void;
  error: (field: string) => string | undefined;
  scope: { register: (name: string, handle: { focus: () => void }) => void };
};
const model = (action: 'apply' | 'request' | 'preview' = 'request') => root(render(action)).props.form as FormModel;
const press = (action: 'apply' | 'request' | 'preview' = 'request') => {
  const view = render(action);
  (root(view).props.form as FormModel).submit(root(view).props.onSubmit as () => void);
};
const step = (label: string) => {
  const node = render('request').find((n) => n.type === 'StepperField' && n.props.label === 'Phòng')!;
  const value = Number(node.props.value) + (label.startsWith('Tăng') ? 10 : -10);
  (node.props.onChange as (v: number) => void)(Math.max(0, value));
};
const lastCheck = () => state.mutations[0]!.mock.calls.at(-1)!;

it('preselects custom with enough room blocks from server usage and shows automatic total without a quote button', () => {
  const view = render('request');
  expect(view.find((n) => n.type === 'RadioCard' && n.props.label === 'Tùy chỉnh')?.props.selected).toBe(true);
  expect(text(view)).toContain('Tổng giá');
  expect(text(view)).not.toContain('Xem tổng giá');
  expect(text(view)).toContain('Chốt gói');
  press();
  expect(lastCheck()[0]).toMatchObject({
    planCode: 'BASE',
    optionCodes: ['CAPACITY_ROOMS'],
    optionQuantities: { CAPACITY_ROOMS: 1 },
  });
});
it('shows the exact published combo amount for the selected term', () => {
  state.queries.catalog = [
    plan('BASE', { kind: 'BASE' }),
    plan('PRO', {
      prices: [
        { months: 1, amount: 449000, currency: 'VND' },
        { months: 3, amount: 1280123, currency: 'VND' },
      ],
    }),
  ];
  const choice = () => render('request').find((node) => node.type === 'RadioCard' && node.props.label === 'PRO');
  expect(choice()?.props.description).toMatch(/449\.000/);
  const period = render('request').find((node) => node.props.accessibilityLabel === 'Kỳ sử dụng');
  (period?.props.onValueChange as (months: string) => void)('3');
  expect(choice()?.props.description).toMatch(/1\.280\.123/);
});

it('capacity steppers buy blocks, allow zero and disappear on a combo', () => {
  step('Tăng Phòng');
  press();
  expect(lastCheck()[0].optionQuantities).toEqual({ CAPACITY_ROOMS: 2 });
  step('Giảm Phòng');
  step('Giảm Phòng');
  press();
  expect(lastCheck()[0].optionQuantities).toEqual({});
  expect(lastCheck()[0].optionCodes).toEqual([]);
  choose('PRO');
  const view = render('request');
  expect(view.some((n) => n.type === 'StepperField')).toBe(false);
  press();
  expect(lastCheck()[0]).toMatchObject({ planCode: 'PRO', optionQuantities: {} });
});
it('keeps purchase pressable before a preview exists and obtains a fresh server check', () => {
  state.quote = undefined;
  const button = render('request').find((n) => n.type === 'FormSubmit')!;
  expect(button.props.disabled).not.toBe(true);
  press();
  expect(state.mutations[0]).toHaveBeenCalledOnce();
});
it('shows the Enterprise notice without locking the purchase', () => {
  state.quote = { ...quoted, roomLimit: 110 };
  const view = render('request');
  expect(text(view).some((t) => t.includes('liên hệ Agency để tư vấn Enterprise'))).toBe(true);
  expect(view.find((n) => n.type === 'FormSubmit')?.props.disabled).not.toBe(true);
});
it('shows precise capacity issues alongside a price', () => {
  state.quote = { ...quoted, roomLimit: 20, capacityViolations: [{ resource: 'rooms', used: 30, limit: 20 }] };
  const view = render('request');
  expect(text(view)).toContain('Tổng giá');
  expect(view.some((n) => n.props.role === 'alert')).toBe(true);
});
it('tells under "Cơ sở dùng chung" that a plan is sold with its hotels fixed for the term', () => {
  expect(text(render('request'))).toContain('Sau khi gói được duyệt, không thể đổi khách sạn đến hết kỳ.');
});
it('reports a place of the plan left empty on the hotel field after the press, not in a toast or the price panel', () => {
  state.queries.property = [hotel, { ...hotel, id: 'annex', name: 'Song Han 2' }];
  state.queries.configuration = {
    subscriptions: [],
    usage: [
      { accommodationId: 'hotel', rooms: 30, staff: 5 },
      { accommodationId: 'annex', rooms: 0, staff: 0 },
    ],
  };
  const issue = { resource: 'coverage', used: 1, limit: 2 };
  state.quote = { ...quoted, propertyLimit: 2, capacityViolations: [issue] };
  // Nothing is said before the press (D2), and the price panel never lists it.
  expect(model().error('accommodationIds')).toBeUndefined();
  expect(render('request').some((n) => n.props.role === 'alert')).toBe(false);
  press();
  expect(lastCheck()[0].accommodationIds).toEqual(['hotel']);
  // The press's fresh check refuses with the violation; the field shows it and the button stays pressable.
  state.checkError = subscriptionCapacityError(issue);
  const view = render('request');
  expect(model().error('accommodationIds')).toBe(String(state.checkError));
  expect(view.some((n) => n.type === 'ToastNotice')).toBe(false);
  expect(view.find((n) => n.type === 'FormSubmit')?.props.disabled).not.toBe(true);
  // Choosing the missing hotel clears the refusal and the next press checks both.
  state.checkError = null;
  const annex = render('request').find((n) => n.type === 'Checkbox' && n.props.id === 'selected-property-annex')!;
  (annex.props.onCheckedChange as (checked: boolean) => void)(true);
  press();
  expect(lastCheck()[0].accommodationIds).toEqual(['hotel', 'annex']);
});
it('checks the quote again and confirms a change before sending to the Agency', async () => {
  press();
  const success = lastCheck()[1].onSuccess;
  await success({ ...quoted, replacedPlan: { code: 'TRIAL', name: 'Dùng thử' } });
  expect(state.mutations[2]).not.toHaveBeenCalled();
  const dialog = render('request').find((n) => n.type === 'ConfirmationDialog')!;
  expect(dialog.props).toMatchObject({
    title: 'Đổi sang gói Tùy chỉnh?',
    description: `Gói hiện tại (Dùng thử) sẽ kết thúc ngay khi gói mới được kích hoạt. Giá gói mới tính đủ ${new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(quoted.amount)}, không trừ phần còn lại của gói cũ.`,
    cancelLabel: 'Quay lại',
    confirmLabel: 'Đồng ý, tiếp tục',
  });
  (dialog.props.onConfirm as () => void)();
  expect(state.mutations[2]).toHaveBeenCalledWith(
    expect.objectContaining({ expectedQuote: 'quote-1', optionQuantities: { CAPACITY_ROOMS: 1 } }),
    expect.any(Object),
  );
});
it('sends a renewal directly after the fresh quote and leaves Agency preview read only', async () => {
  press();
  await lastCheck()[1].onSuccess(quoted);
  expect(state.mutations[2]).toHaveBeenCalledOnce();
  expect(text(render('preview'))).not.toContain('Chốt gói');
  expect(text(render('preview'))).not.toContain('Áp dụng ngay');
});
it('keeps Admin apply and the current expiry', async () => {
  const view = render('apply');
  expect(text(view)).toContain('Áp dụng ngay');
  expect(text(view)).toContain('Gói hiện tại hết hạn lúc at 2026-11-01T00:00:00Z');
  press('apply');
  await lastCheck()[1].onSuccess({ ...quoted, replacedPlan: { code: 'TRIAL', name: 'Dùng thử' } });
  expect(render('apply').some((n) => n.type === 'ConfirmationDialog')).toBe(false);
  expect(state.mutations[1]).toHaveBeenCalledWith(
    expect.objectContaining({ expectedQuote: 'quote-1' }),
    expect.any(Object),
  );
});
it('keeps hotel and term selectors in popovers and sends the selected term', () => {
  const field = render('request').find((n) => n.type === 'SelectField' && n.props.accessibilityLabel === 'Kỳ sử dụng')!;
  expect(field.props.appearance).toBe('popover');
  (field.props.onValueChange as (v: string) => void)('6');
  press();
  expect(lastCheck()[0].months).toBe(6);
});

it('restoring a combo after custom capacity removes the now-hidden blocks from the purchase', () => {
  state.queries.catalog = [
    plan('BASE', { kind: 'BASE', roomLimit: 20, staffLimit: 5 }),
    roomCapacity,
    plan('GUEST_OPERATIONS', { kind: 'FEATURE', propertyLimit: 0, roomLimit: 0, staffLimit: 0 }),
    plan('PRO', { componentCodes: ['GUEST_OPERATIONS'] }),
  ];
  choose('PRO');
  const toggle = (checked: boolean) => {
    const field = render('request').find((n) => n.type === 'Checkbox' && n.props.id === 'option-GUEST_OPERATIONS')!;
    (field.props.onCheckedChange as (value: boolean) => void)(checked);
  };
  toggle(false);
  step('Tăng Phòng');
  press();
  expect(lastCheck()[0].optionQuantities).toEqual({ CAPACITY_ROOMS: 1 });
  toggle(true);
  expect(render('request').some((n) => n.type === 'StepperField')).toBe(false);
  press();
  expect(lastCheck()[0]).toMatchObject({ planCode: 'PRO', optionCodes: ['GUEST_OPERATIONS'], optionQuantities: {} });
});

it('a purchase with no covered hotel stays pressable and focuses the coverage error without checking a quote', async () => {
  const tick = (checked: boolean) => {
    const field = render('request').find((n) => n.type === 'Checkbox' && n.props.id === 'selected-property-hotel')!;
    (field.props.onCheckedChange as (value: boolean) => void)(checked);
  };
  tick(false);
  expect(render('request').find((n) => n.type === 'FormSubmit')?.props.disabled).not.toBe(true);
  expect(model().error('accommodationIds')).toBeUndefined();
  const focus = vi.fn();
  model().scope.register('accommodationIds', { focus });
  press();
  expect(state.mutations[0]).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(focus).toHaveBeenCalledOnce());
  expect(model().error('accommodationIds')).toBe('Chọn ít nhất một cơ sở dùng chung gói.');
  tick(true);
  expect(model().error('accommodationIds')).toBeUndefined();
  press();
  expect(lastCheck()[0].accommodationIds).toEqual(['hotel']);
});
it.each(['TRIAL', 'ENTERPRISE'])(
  'opens custom for a current %s while retaining its revision for the purchase check',
  (planCode) => {
    state.queries.configuration = {
      subscriptions: [{ ...subscription, planCode }],
      usage: [{ accommodationId: 'hotel', rooms: 30, staff: 5 }],
    };
    const view = render('request');
    expect(view.find((n) => n.type === 'RadioCard' && n.props.label === 'Tùy chỉnh')?.props.selected).toBe(true);
    press();
    expect(lastCheck()[0]).toMatchObject({
      subscriptionId: subscription.id,
      expectedRevision: subscription.revision,
      planCode: 'BASE',
      optionQuantities: { CAPACITY_ROOMS: 1 },
    });
  },
);
it('going back from a change confirmation closes it and sends nothing', async () => {
  press();
  await lastCheck()[1].onSuccess({ ...quoted, replacedPlan: { code: 'BASE', name: 'Base' } });
  const dialog = render('request').find((n) => n.type === 'ConfirmationDialog')!;
  expect(dialog.props.description).toContain('Gói tùy chọn');
  (dialog.props.onClose as () => void)();
  expect(render('request').some((n) => n.type === 'ConfirmationDialog')).toBe(false);
  expect(state.mutations[2]).not.toHaveBeenCalled();
});
it('the change confirmation names only hotels losing coverage and sends the captured coverage', async () => {
  state.queries.property = [hotel, { ...hotel, id: 'annex', name: 'Song Han 2' }];
  state.queries.configuration = {
    subscriptions: [{ ...subscription, accommodationIds: ['hotel', 'annex'] }],
    usage: [
      { accommodationId: 'hotel', rooms: 30, staff: 5 },
      { accommodationId: 'annex', rooms: 0, staff: 0 },
    ],
  };
  const checkbox = render('request').find((n) => n.type === 'Checkbox' && n.props.id === 'selected-property-annex')!;
  expect(checkbox.props.disabled).toBeFalsy();
  (checkbox.props.onCheckedChange as (checked: boolean) => void)(false);
  press();
  await lastCheck()[1].onSuccess({ ...quoted, replacedPlan: { code: 'TRIAL', name: 'Dùng thử' } });
  const dialog = render('request').find((n) => n.type === 'ConfirmationDialog')!;
  expect(text(nodes(dialog.props.children))).toEqual(['Cơ sở sẽ bị khóa khi kích hoạt gói mới:', 'Song Han 2']);
  expect(state.mutations[2]).not.toHaveBeenCalled();
  (dialog.props.onConfirm as () => void)();
  expect(state.mutations[2]).toHaveBeenCalledWith(
    expect.objectContaining({ accommodationIds: ['hotel'] }),
    expect.any(Object),
  );
});
it('the hotel selector uses the shared popover and changes the visible property', () => {
  state.queries.property = [hotel, { ...hotel, id: 'annex', name: 'Song Han 2' }];
  const field = render('request').find(
    (n) => n.type === 'SelectField' && n.props.accessibilityLabel === 'Cơ sở sử dụng',
  )!;
  expect(field.props.appearance).toBe('popover');
  expect(field.props.value).toBe('hotel');
  (field.props.onValueChange as (value: string) => void)('annex');
  expect(
    render('request').find((n) => n.type === 'SelectField' && n.props.accessibilityLabel === 'Cơ sở sử dụng')?.props
      .value,
  ).toBe('annex');
});

const priceNotice = 'Giá vừa thay đổi. Vui lòng xem lại tổng giá rồi bấm Chốt gói.';
const money = (amount: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);

it.each(['request', 'apply'] as const)(
  '%s shows a changed price in the summary without submitting, then submits on the second press',
  async (action) => {
    state.queries.configuration = {
      subscriptions: [{ ...subscription, optionCodes: ['CAPACITY_ROOMS'], optionQuantities: { CAPACITY_ROOMS: 1 } }],
      usage: [{ accommodationId: 'hotel', rooms: 30, staff: 5 }],
    };
    const fresh = { ...quoted, token: 'fresh-price', amount: 358000, lines: [{ ...quoted.lines[0]!, amount: 309000 }] };
    press(action);
    await lastCheck()[1].onSuccess(fresh);
    expect(state.mutations[1]).not.toHaveBeenCalled();
    expect(state.mutations[2]).not.toHaveBeenCalled();
    const view = render(action);
    const summary = view.find((node) => node.props.role === 'region')!;
    expect(text(nodes(summary))).toContain(money(358000));
    expect(text(nodes(summary))).toContain(money(309000));
    expect(text(view)).toContain(priceNotice);
    expect(view.find((node) => node.type === 'StepperField' && node.props.label === 'Phòng')?.props.value).toBe(10);
    expect(state.cacheQuote).toHaveBeenCalledWith(
      expect.arrayContaining(['quote', expect.objectContaining({ optionQuantities: { CAPACITY_ROOMS: 1 } })]),
      fresh,
    );
    press(action);
    await lastCheck()[1].onSuccess(fresh);
    expect(state.mutations[action === 'apply' ? 1 : 2]).toHaveBeenCalledWith(
      expect.objectContaining({ expectedQuote: fresh.token, optionQuantities: { CAPACITY_ROOMS: 1 } }),
      expect.any(Object),
    );
    expect(text(render(action))).not.toContain(priceNotice);
  },
);
it.each(['request', 'apply'] as const)(
  '%s accepts an identical summary with a new token on the first press',
  async (action) => {
    press(action);
    await lastCheck()[1].onSuccess({ ...quoted, token: 'new-token', startsAt: '2026-10-30T00:00:00Z' });
    expect(state.mutations[action === 'apply' ? 1 : 2]).toHaveBeenCalledWith(
      expect.objectContaining({ expectedQuote: 'new-token' }),
      expect.any(Object),
    );
    expect(text(render(action))).not.toContain(priceNotice);
  },
);
it.each(['request', 'apply'] as const)('%s never submits a price before a preview has rendered', async (action) => {
  state.quote = undefined;
  press(action);
  // An automatic preview arriving after the press was not visible at that press either.
  state.quote = quoted;
  await lastCheck()[1].onSuccess(quoted);
  expect(state.mutations[1]).not.toHaveBeenCalled();
  expect(state.mutations[2]).not.toHaveBeenCalled();
  expect(text(render(action))).toContain(money(quoted.amount));
  expect(text(render(action))).toContain(priceNotice);
});
it.each([
  { propertyLimit: 2 },
  { roomLimit: 40 },
  { staffLimit: 10 },
  { lines: [{ ...quoted.lines[0]!, name: 'Updated foundation' }] },
  { lines: [{ ...quoted.lines[0]!, quantity: 2 }] },
  { lines: [{ ...quoted.lines[0]!, amount: 309000 }] },
  { lines: [...quoted.lines, { code: 'EXTRA', name: 'Extra', quantity: 1, amount: 0 }] },
])('requires review when a visible line or limit changes at the same total: %j', async (change) => {
  const fresh = { ...quoted, ...change };
  press();
  await lastCheck()[1].onSuccess(fresh);
  expect(state.mutations[2]).not.toHaveBeenCalled();
  expect(state.cacheQuote).toHaveBeenCalledWith(expect.any(Array), fresh);
  expect(text(render('request'))).toContain(priceNotice);
});
it('updates the summary and the replaced-plan modal with the fresh quote', async () => {
  const fresh = { ...quoted, token: 'replacement', amount: 358000, replacedPlan: { code: 'TRIAL', name: 'Dùng thử' } };
  press();
  await lastCheck()[1].onSuccess(fresh);
  expect(render('request').some((node) => node.type === 'ConfirmationDialog')).toBe(false);
  press();
  await lastCheck()[1].onSuccess(fresh);
  const view = render('request');
  expect(text(view)).toContain(money(fresh.amount));
  const dialog = view.find((node) => node.type === 'ConfirmationDialog')!;
  expect(dialog.props.description).toContain(money(fresh.amount));
  expect(state.mutations[2]).not.toHaveBeenCalled();
  (dialog.props.onConfirm as () => void)();
  expect(state.mutations[2]).toHaveBeenCalledWith(
    expect.objectContaining({ expectedQuote: fresh.token }),
    expect.any(Object),
  );
});
it('shows monthly catalog prices and capacity units in a single line', () => {
  state.queries.catalog = [
    plan('BASE', { kind: 'BASE', roomLimit: 20, staffLimit: 5 }),
    plan('CAPACITY_PROPERTY', {
      kind: 'CAPACITY',
      propertyLimit: 1,
      roomLimit: 0,
      staffLimit: 0,
      prices: [{ months: 1, amount: 149000, currency: 'VND' }],
    }),
    plan('CAPACITY_ROOMS', { ...roomCapacity, prices: [{ months: 1, amount: 49000, currency: 'VND' }] }),
    plan('CAPACITY_STAFF', {
      kind: 'CAPACITY',
      propertyLimit: 0,
      roomLimit: 0,
      staffLimit: 5,
      prices: [{ months: 1, amount: 29000, currency: 'VND' }],
    }),
  ];
  const view = render('request');
  expect(text(view)).toEqual(
    expect.arrayContaining([
      `+${money(149000)} mỗi cơ sở`,
      `+${money(49000)} mỗi 10 phòng`,
      `+${money(29000)} mỗi 5 nhân viên`,
    ]),
  );
  const term = view.find((node) => node.type === 'SelectField' && node.props.accessibilityLabel === 'Kỳ sử dụng')!;
  (term.props.onValueChange as (value: string) => void)('6');
  expect(text(render('request'))).toContain(`+${money(49000)} mỗi 10 phòng`);
  state.queries.catalog = [
    plan('BASE', { kind: 'BASE', roomLimit: 20, staffLimit: 5 }),
    plan('CAPACITY_ROOMS', { ...roomCapacity, roomLimit: 15, prices: [{ months: 1, amount: 59000, currency: 'VND' }] }),
  ];
  expect(text(render('request'))).toContain(`+${money(59000)} mỗi 15 phòng`);
});

it('shows the sent-request popup after a request goes out and its buttons open the requests or just close', async () => {
  press();
  await lastCheck()[1].onSuccess(quoted);
  state.mutations[2]!.mock.calls.at(-1)![1].onSuccess();
  const onViewRequests = vi.fn();
  const popup = render('request', { onViewRequests }).find((n) => n.type === 'DesktopOverlay')!;
  expect(popup.props.title).toBe('Đã gửi yêu cầu gói');
  const view = nodes(popup.props.children);
  expect(text(view)).toEqual(
    expect.arrayContaining([
      'Agency quản lý cơ sở đang xem yêu cầu. Gói chỉ thay đổi sau khi StayFlow kích hoạt.',
      `Tùy chỉnh · 1 tháng · ${new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(quoted.amount)}`,
    ]),
  );
  expect(view.find((n) => n.type === 'StageSteps')!.props).toMatchObject({
    current: 2,
    labels: ['Đã gửi', 'Agency duyệt', 'StayFlow kích hoạt'],
  });
  const buttons = nodes(popup.props.footer);
  (buttons.find((n) => text([n]).includes('Đóng'))!.props.onPress as () => void)();
  expect(render('request').some((n) => n.type === 'DesktopOverlay')).toBe(false);
  expect(onViewRequests).not.toHaveBeenCalled();

  state.mutations[2]!.mock.calls.at(-1)![1].onSuccess();
  const again = render('request', { onViewRequests }).find((n) => n.type === 'DesktopOverlay')!;
  (nodes(again.props.footer).find((n) => text([n]).includes('Xem yêu cầu'))!.props.onPress as () => void)();
  expect(onViewRequests).toHaveBeenCalledOnce();
  expect(render('request').some((n) => n.type === 'DesktopOverlay')).toBe(false);
});

it('replaces the purchase with the pending-request footer while a request is open, and sends nothing', () => {
  const onViewRequests = vi.fn();
  const open = render('request', { requestOpen: true, onViewRequests });
  expect(text(open)).toContain('Đã có yêu cầu đang chờ xử lý');
  expect(text(open)).not.toContain('Chốt gói');
  expect(open.some((n) => n.type === 'FormSubmit')).toBe(false);
  (open.find((n) => text([n]).includes('Xem yêu cầu →'))!.props.onPress as () => void)();
  expect(onViewRequests).toHaveBeenCalledOnce();
  press();
  const noRequest = render('request', { requestOpen: false });
  expect(text(noRequest)).toContain('Chốt gói');
  expect(noRequest.some((n) => n.type === 'FormSubmit')).toBe(true);
  // Admin apply is never gated by an Owner request.
  expect(text(render('apply', { requestOpen: true }))).toContain('Áp dụng ngay');
});
