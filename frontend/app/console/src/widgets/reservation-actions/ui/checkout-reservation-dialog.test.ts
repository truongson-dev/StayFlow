import * as React from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import type { ManagedReservation, ReservationCheckout } from '@repo/entities/reservation';
import type { CheckOutProcessPort } from '@repo/features/check-out-process';
const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  mutate: vi.fn(),
  inspectionDone: false,
  required: true,
  phase: 'INSPECTION_PENDING',
  overdue: null as unknown,
  policy: null as string | null,
  refetch: vi.fn(),
  mustSettle: false,
  // The effects of the last render, run by a test to see what the dialog reports to the process log.
  effects: [] as (() => void)[],
  // What the dialog keeps between renders (its refs and memos), by call order, the way React would.
  kept: [] as unknown[],
  keptCursor: 0,
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
  useRef: (current: unknown) => (state.kept[state.keptCursor++] ??= { current }),
  useMemo: (create: () => unknown) => (state.kept[state.keptCursor++] ??= create()),
  useEffect: (effect: () => void) => {
    state.effects.push(effect);
  },
  useLayoutEffect: vi.fn(),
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
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    [
      'Button',
      'ChoicePicker',
      'Bed',
      'Wallet',
      'SuccessMark',
      'Check',
      'Clipboard',
      'Calendar',
      'Clock',
      'KeyRound',
      'ClipboardPen',
      'Checkbox',
      'Field',
      'Input',
      'Label',
      'Text',
      'ToastNotice',
      'XStack',
      'YStack',
      'FieldGroup',
    ].map((name) => [name, name]),
  ),
  Form: Object.assign(() => null, { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () =>
  Object.fromEntries(
    ['DesktopOverlay', 'DesktopOverlayClose', 'CardActionsMenu', 'ChoiceField', 'InfoStrip'].map((name) => [
      name,
      name,
    ]),
  ),
);
vi.mock('@di/ui/operations-empty.web', () => ({ OperationsEmptyIllustration: 'OperationsEmptyIllustration' }));
vi.mock('@di/ui/progress-steps.web', () => ({ ProgressSteps: 'ProgressSteps' }));
vi.mock('@di/ui/record-detail.web', () => ({ RecordSummary: 'RecordSummary', RecordFields: 'RecordFields' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key, intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', () => ({ formatDateTime: String, requestError: String, newIdempotencyKey: () => 'key' }));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: () => ({ mutate: state.mutate, isPending: false, isError: false, error: null }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    isError: false,
    refetch: state.refetch,
    data: queryKey.includes('checkout')
      ? {
          state: state.phase,
          folioId: 'folio',
          inspectionRequired: state.required,
          inspectionCompletedAt: state.inspectionDone ? '2026-10-24T04:00:00Z' : null,
          inspectionTaskId: null,
          reviewVersion: 0,
          policyCode: state.policy,
          policyParams: state.policy ? { amount: 300000, roomTotal: 1000000, adjustedRoomTotal: 500000 } : {},
          overdue: state.overdue,
          mustSettle: state.mustSettle,
        }
      : undefined,
  }),
}));
vi.mock('./checkout-chat', () => ({ CheckoutChat: 'CheckoutChat' }));
import { CheckoutReservationDialog } from './checkout-reservation-dialog';
import { CheckoutActionsMenu } from './checkout-actions';
import { CheckoutOverdue } from './checkout-overdue';
import { CheckoutLateChoice } from './checkout-late-choice';
type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [
          value as Node,
          ...nodes((value as Node).props.children),
          ...nodes((value as Node).props.footer),
          ...nodes((value as Node).props.primaryAction),
        ]
      : [];
const stay: ManagedReservation = {
  id: 'stay',
  bookingId: null,
  code: 'STAY0001',
  status: 'IN_HOUSE',
  roomId: 'room',
  roomCode: '107',
  roomTypeId: 'type',
  roomTypeName: 'Deluxe',
  ratePlan: 'DAY',
  checkIn: '2026-10-23T07:00:00Z',
  checkOut: '2026-10-25T05:00:00Z',
  checkedOutAt: null,
  overdue: false,
  occupants: [],
  price: null,
};
const settlement = vi.fn<(options: unknown) => null>(() => null);
// A process log that takes every moment and shows nothing: the tests that look elsewhere need a port all the same.
const silent: CheckOutProcessPort = {
  openCase: async () => ({ caseId: 'case', created: true }),
  step: async () => undefined,
  abandon: async () => undefined,
};
const render = (processSteps: CheckOutProcessPort = silent) => {
  state.cursor = 0;
  state.keptCursor = 0;
  state.effects = [];
  return nodes(
    CheckoutReservationDialog({
      processSteps,
      action: { kind: 'checkout', reservationId: stay.id },
      stay,
      deps: {
        client: createHttpClient({ baseUrl: 'https://api.test' }),
        queryClient: new QueryClient(),
        sessionScope: 'staff',
        accommodationId: 'hotel',
      },
      timeZone: 'Asia/Ho_Chi_Minh',
      can: () => true,
      onClose: vi.fn(),
      renderSettlement: settlement,
    }),
  );
};
type FormModel = { submit: (onValid: () => void) => void; error: (field: string) => string | undefined };
const button = (label: string, tree = render()) =>
  tree.find((node) => (node.type === 'Button' || node.type === 'FormSubmit') && node.props.children === label)!;
const root = (tree: Node[]) => tree.find((node) => typeof node.props.onSubmit === 'function')!;
const fieldError = (field: string) => (root(render()).props.form as FormModel).error(field);
// Form.Submit runs the form's submit with the dialog's handler.
const press = (label: string) => {
  const tree = render();
  const action = button(label, tree);
  expect(action.props.disabled).not.toBe(true);
  expect(action.props.blocked).toBeFalsy();
  if (action.type === 'FormSubmit')
    (root(tree).props.form as FormModel).submit(root(tree).props.onSubmit as () => void);
  else (action.props.onPress as () => void)();
};
const respond = (status: ReservationCheckout['state'], balance = 0) => {
  state.phase = status;
  const callbacks = state.mutate.mock.calls.at(-1)![1];
  callbacks.onSuccess({
    reservationId: stay.id,
    state: status,
    folioId: 'folio',
    balance,
    inspectionTaskId: 'task',
  });
};
beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.kept = [];
  state.mustSettle = false;
  state.mutate.mockClear();
  settlement.mockClear();
  state.required = true;
  state.phase = 'INSPECTION_PENDING';
  state.refetch.mockClear();
  state.inspectionDone = false;
  state.overdue = null;
  state.policy = null;
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('observes inspection without writing and requires an explicit fee decision', () => {
  state.inspectionDone = true;
  state.phase = 'REVIEW_REQUIRED';
  expect(button('Tiếp tục').props.disabled).not.toBe(true);
  expect(state.mutate).not.toHaveBeenCalled();
  press('Tiếp tục');
  // Without a fee decision the action stays enabled: a press shows the problem and sends nothing.
  press('Lưu phí và tiếp tục');
  expect(state.mutate).not.toHaveBeenCalled();
  expect(fieldError('reviewChoice')).toBe('Chọn có phí phát sinh hoặc không có phí.');
  const choice = render().find((node) => node.type === 'ChoicePicker' && node.props.label === 'Phí phát sinh')!;
  (choice.props.onValueChange as (value: 'none') => void)('none');
  press('Xác nhận và tiếp tục');
  expect(state.mutate.mock.calls[0]![0]).toMatchObject({
    keyReturned: false,
    extras: [],
    reviewNote: 'Không có phí phát sinh',
    expectedReviewVersion: 0,
  });
  respond('KEY_RETURN_REQUIRED');
  press('Hoàn tất');
  expect(state.mutate).toHaveBeenCalledOnce();
  expect(fieldError('keyReturned')).toBe('Xác nhận đã nhận lại chìa khóa để hoàn tất.');
});

it('refreshes settlement with GET after payment without issuing another checkout write', () => {
  state.inspectionDone = true;
  state.phase = 'PAYMENT_REQUIRED';
  render();
  const options = settlement.mock.calls.at(-1)![0] as { required: boolean; onSettled: () => void };
  expect(options).toMatchObject({ required: true, folioId: 'folio' });
  options.onSettled();
  expect(state.refetch).toHaveBeenCalledOnce();
  expect(state.mutate).not.toHaveBeenCalled();
});

it('keeps the early departure quote uncommitted until the desk confirms checkout charges', () => {
  state.inspectionDone = true;
  state.phase = 'REVIEW_REQUIRED';
  state.policy = 'BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED';
  render();
  expect(state.mutate).not.toHaveBeenCalled();
  expect(settlement).not.toHaveBeenCalled();
  press('Tiếp tục');
  const quoted = render();
  expect(quoted.some((node) => node.type === 'Text' && node.props.children === 'Giá dự kiến · chưa áp dụng')).toBe(
    true,
  );
  expect(quoted.some((node) => node.type === 'Text' && node.props.children === 'Tiền phòng hiện tại (trước VAT)')).toBe(
    true,
  );
  const choice = quoted.find((node) => node.type === 'ChoicePicker' && node.props.label === 'Phí phát sinh')!;
  (choice.props.onValueChange as (value: string) => void)('none');
  expect(state.mutate).not.toHaveBeenCalled();
  press('Xác nhận chi phí trả phòng');
  expect(state.mutate.mock.calls[0]![0]).toMatchObject({ confirmEarlyDeparture: true, keyReturned: false, extras: [] });
  respond('PAYMENT_REQUIRED', 500000);
  settlement.mockClear();
  render();
  expect(settlement).toHaveBeenCalledOnce();
});

it('requires deliberate key confirmation even when reopening an already reviewed checkout', () => {
  state.inspectionDone = true;
  state.phase = 'KEY_RETURN_REQUIRED';
  press('Hoàn tất');
  expect(state.mutate).not.toHaveBeenCalled();
  expect(fieldError('keyReturned')).toBe('Xác nhận đã nhận lại chìa khóa để hoàn tất.');
  const key = render().find((node) => node.type === 'Checkbox')!;
  (key.props.onCheckedChange as (value: boolean) => void)(true);
  press('Hoàn tất');
  expect(state.mutate.mock.calls[0]![0]).toMatchObject({ keyReturned: true });
  expect(state.mutate.mock.calls[0]![0]).not.toHaveProperty('extras');
});

it('keeps the completed modal when the refreshed stay becomes checked out', () => {
  const previous = stay.status;
  try {
    stay.status = 'CHECKED_OUT';
    expect(render().find((node) => node.type === 'DesktopOverlay')!.props.title).toBe('Đã trả phòng · {0}');
    expect(state.mutate).not.toHaveBeenCalled();
  } finally {
    stay.status = previous;
  }
});

it('asks the desk to send the room to inspection or skip it, and posts only that choice', () => {
  state.phase = 'NOT_STARTED';
  expect(button('Bỏ qua')).toBeDefined();
  press('Gửi kiểm phòng');
  expect(state.mutate.mock.calls[0]![0]).toEqual({ reservationId: stay.id, choice: 'requested' });
  state.mutate.mockClear();
  press('Bỏ qua');
  expect(state.mutate.mock.calls[0]![0]).toEqual({ reservationId: stay.id, choice: 'skipped' });
  // Skipping goes on to the fee step without any further write.
  state.mutate.mock.calls[0]![1].onSuccess({
    reservationId: stay.id,
    state: 'REVIEW_REQUIRED',
    inspectionTaskId: null,
  });
  expect(render().some((node) => node.type === 'ChoicePicker' && node.props.label === 'Phí phát sinh')).toBe(true);
});

it('while the sent inspection is pending only the skip is offered, and it says it cancels the task', () => {
  state.phase = 'INSPECTION_PENDING';
  expect(button('Gửi kiểm phòng', render())).toBeUndefined();
  expect(button('Bỏ qua').props.disabled).not.toBe(true);
  expect(
    render().some(
      (node) =>
        node.type === 'Text' &&
        node.props.children === 'Bỏ qua sẽ hủy việc kiểm phòng đang chờ và chuyển sang phí phát sinh.',
    ),
  ).toBe(true);
});

it('offers the checkout actions menu with the cancellation only', () => {
  const menu = () =>
    render().find((node) => node.type === 'DesktopOverlay' && node.props.title === 'Trả phòng · {0}')!.props
      .headerActions as Node;
  state.phase = 'INSPECTION_PENDING';
  expect(menu().type).toBe(CheckoutActionsMenu);
  expect(Object.keys(menu().props)).toEqual(['onCancel']);
});

it('shows the nights a stay left on past its check-out owes in the fee step, and only then', () => {
  state.inspectionDone = true;
  state.phase = 'REVIEW_REQUIRED';
  const overdue = {
    scheduledCheckOut: '2026-10-25T05:00:00Z',
    departureAt: '2026-10-27T08:00:00Z',
    lateMinutes: 180,
    lateAmount: 300000,
    nights: [{ date: '2026-10-25', amount: 1000000 }],
  };
  press('Tiếp tục');
  expect(render().some((node) => node.type === CheckoutOverdue)).toBe(false);
  state.overdue = overdue;
  const shown = render().find((node) => node.type === CheckoutOverdue)!;
  expect(shown.props).toMatchObject({ overdue, waived: false, timeZone: 'Asia/Ho_Chi_Minh' });
});

it('keeps the late surcharge decision on screen once the desk has chosen, and the waiver leaves the total', () => {
  state.inspectionDone = true;
  state.phase = 'REVIEW_REQUIRED';
  state.policy = 'BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED';
  state.overdue = {
    scheduledCheckOut: '2026-10-25T05:00:00Z',
    departureAt: '2026-10-27T08:00:00Z',
    lateMinutes: 180,
    lateAmount: 300000,
    nights: [{ date: '2026-10-25', amount: 1000000 }],
  };
  press('Tiếp tục');
  const choice = () => render().find((node) => node.type === CheckoutLateChoice)!;
  expect(choice().props.value).toBe('');
  (choice().props.onChange as (value: string) => void)('skip');
  expect(choice().props.value).toBe('skip');
  expect(render().find((node) => node.type === CheckoutOverdue)!.props.waived).toBe(true);
  (choice().props.onChange as (value: string) => void)('apply');
  expect(render().find((node) => node.type === CheckoutOverdue)!.props.waived).toBe(false);
});

// What the dialog reports to the process log, as `open stay` and `LIFECYCLE element[>next]` in the order it happens.
function reporting() {
  const log: string[] = [];
  const port: CheckOutProcessPort = {
    openCase: async ({ subject }) => {
      log.push(`open ${subject.id}`);
      return { caseId: 'case', created: true };
    },
    step: async (_caseId, event) => {
      log.push(
        `${event.lifecycle} ${event.elementId.replace('Task_', '')}${event.next ? `>${event.next.replace('Task_', '')}` : ''}`,
      );
    },
    abandon: async () => undefined,
  };
  const shown = async () => {
    const tree = render(port);
    for (const effect of state.effects) effect();
    await new Promise((resolve) => setTimeout(resolve, 0));
    return tree;
  };
  return { log, shown };
}

it('begins the checkout of the last room in house as the booking desk, and any other room as the room desk', async () => {
  for (const [mustSettle, opener] of [
    [true, 'ReceptionInitiate'],
    [false, 'ReceptionCheckOutRoom'],
  ] as const) {
    state.kept = [];
    state.mustSettle = mustSettle;
    const { log, shown } = reporting();
    await shown();
    await shown();
    expect(log).toEqual(['open stay', `START ${opener}`]);
  }
});

it('reports a dialog reopened on payment as the payment step, and the key only at its first tick', async () => {
  state.inspectionDone = true;
  state.phase = 'KEY_RETURN_REQUIRED';
  const { log, shown } = reporting();
  await shown();
  expect(log).toEqual(['open stay', 'START ReceptionCheckOutRoom', 'START PrintInvoiceConfirm']);
  log.length = 0;
  const tick = async (value: boolean) => {
    const key = (await shown()).find((node) => node.type === 'Checkbox')!;
    (key.props.onCheckedChange as (checked: boolean) => void)(value);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  await tick(true);
  await tick(false);
  await tick(true);
  expect(log).toEqual(['START ReturnKey', 'COMPLETE ReturnKey', 'START FinalizeCheckout']);
});

it('goes back from payment to the fees as an abort of the invoice step, and forward again as its start', async () => {
  state.inspectionDone = true;
  state.phase = 'PAYMENT_REQUIRED';
  const { log, shown } = reporting();
  await shown();
  log.length = 0;
  // The first `useState(null)` of the dialog is its selected step: the desk goes back (1) and on again (2).
  const selected = state.hooks.findIndex((hook) => hook === null);
  for (const step of [1, 2]) {
    state.hooks[selected] = step;
    await shown();
  }
  expect(log).toEqual([
    'ATE_ABORT PrintInvoiceConfirm>SummarizeCharges',
    'START SummarizeCharges',
    'START PrintInvoiceConfirm',
  ]);
});

it('tells the server the desk printed the invoice', async () => {
  state.inspectionDone = true;
  state.phase = 'PAYMENT_REQUIRED';
  render();
  const options = settlement.mock.calls.at(-1)![0] as { onPrinted: () => void };
  options.onPrinted();
  expect(state.mutate).toHaveBeenCalledWith({ reservationId: stay.id });
});

it.each([
  { choice: 'apply', phase: 'PAYMENT_REQUIRED', balance: 300000 },
  { choice: 'skip', phase: 'PAYMENT_REQUIRED', balance: 100000 },
  { choice: 'apply', phase: 'REFUND_REQUIRED', balance: -100000 },
  { choice: 'skip', phase: 'REFUND_REQUIRED', balance: -300000 },
] as const)(
  'shows settlement after $choice with $phase while the preview still quotes a late fee',
  ({ choice, phase, balance }) => {
    state.inspectionDone = true;
    state.phase = 'REVIEW_REQUIRED';
    state.policy = 'BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED';
    press('Tiếp tục');
    const feeChoice = render().find((node) => node.type === 'ChoicePicker' && node.props.label === 'Phí phát sinh')!;
    (feeChoice.props.onValueChange as (value: string) => void)('none');
    const lateChoice = render().find((node) => node.type === CheckoutLateChoice)!;
    (lateChoice.props.onChange as (value: string) => void)(choice);
    press('Xác nhận chi phí trả phòng');
    expect(state.mutate.mock.calls.at(-1)![0]).toMatchObject({
      applyLateSurcharge: choice === 'apply',
      extras: [],
      keyReturned: false,
    });
    respond(phase, balance);

    settlement.mockClear();
    const payment = render();
    expect(settlement).toHaveBeenCalledOnce();
    expect(settlement.mock.calls[0]![0]).toMatchObject({ folioId: 'folio', required: true });
    expect(button('Xác nhận chi phí trả phòng', payment)).toBeUndefined();

    state.phase = 'KEY_RETURN_REQUIRED';
    press('Hoàn tất');
    expect(state.mutate).toHaveBeenCalledOnce();
    expect(fieldError('keyReturned')).toBe('Xác nhận đã nhận lại chìa khóa để hoàn tất.');
    const key = render().find((node) => node.type === 'Checkbox')!;
    (key.props.onCheckedChange as (value: boolean) => void)(true);
    press('Hoàn tất');
    expect(state.mutate.mock.calls.at(-1)![0]).toMatchObject({
      applyLateSurcharge: choice === 'apply',
      keyReturned: true,
    });
    expect(state.mutate.mock.calls.at(-1)![0]).not.toHaveProperty('extras');
  },
);

it('requires a late fee decision when reopening a checkout awaiting payment', () => {
  state.inspectionDone = true;
  state.phase = 'PAYMENT_REQUIRED';
  state.policy = 'BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED';
  render();
  expect(settlement).not.toHaveBeenCalled();
  press('Tiếp tục');
  expect(render().find((node) => node.type === CheckoutLateChoice)!.props.value).toBe('');
  press('Xác nhận chi phí trả phòng');
  expect(state.mutate).not.toHaveBeenCalled();
  expect(fieldError('lateChoice')).toBe('Chọn tính hoặc miễn phụ thu trả muộn.');
});
