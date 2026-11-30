import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import type { CheckOutProcessPort } from '@repo/features/check-out-process';
const state = vi.hoisted(() => ({
  rooms: [] as { id: string; status: string; roomCode: string | null; reservationId: string | null }[],
  // The step the desk opened (the only `useState(null)` of the dialog); lateSurcharge is what the checkout state quotes.
  selected: null as 0 | 1 | 2 | null,
  lateSurcharge: null as unknown,
  // The checkout workflow the server reports (null: not started) and what the dialog posted.
  workflow: null as Record<string, unknown> | null,
  posted: vi.fn(),
  // The effects of the last render: a test runs them to see what the dialog reports to the process log.
  effects: [] as (() => void)[],
  // What the dialog keeps between renders (its refs and memos), by call order, the way React would.
  kept: [] as unknown[],
  cursor: 0,
  settled: false,
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
  useRef: (initial: unknown) => (state.kept[state.cursor++] ??= { current: initial }),
  useLayoutEffect: vi.fn(),
  useMemo: (create: () => unknown) => (state.kept[state.cursor++] ??= create()),
  useEffect: (effect: () => void) => {
    state.effects.push(effect);
  },
  useState: (initial: unknown) => [
    initial === null ? state.selected : typeof initial === 'function' ? initial() : initial,
    vi.fn(),
  ],
}));
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    [
      'Bed',
      'Clipboard',
      'Wallet',
      'Button',
      'Checkbox',
      'Field',
      'FieldGroup',
      'Input',
      'Label',
      'LoadFailedState',
      'ChoicePicker',
      'SuccessMark',
      'Text',
      'ToastNotice',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
  // The tree is inspected, not rendered: Form keeps its props, Submit stays a named element.
  Form: Object.assign(() => null, { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () =>
  Object.fromEntries(
    ['ChoiceField', 'DesktopOverlay', 'DesktopOverlayClose', 'InfoStrip', 'CardActionsMenu'].map((name) => [
      name,
      name,
    ]),
  ),
);
vi.mock('@di/ui/progress-steps.web', () => ({ ProgressSteps: 'ProgressSteps' }));
vi.mock('@di/ui/operations-empty.web', () => ({ OperationsEmptyIllustration: 'OperationsEmptyIllustration' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...args: unknown[]) =>
      args.reduce<string>((text, arg, i) => text.replace(`{${i}}`, String(arg)), key),
    message: String,
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', () => ({ formatDateTime: String, requestError: String, newIdempotencyKey: () => 'key' }));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
  useMutation: () => ({ mutateAsync: state.posted, isPending: false, isError: false, error: null }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => {
    const success = { isSuccess: true, isError: false, isPending: false, error: null, refetch: vi.fn() };
    if (queryKey[0] === 'booking' && queryKey.includes('checkout'))
      return {
        ...success,
        data: {
          bookingId: 'b-1',
          bookingStatus: 'CHECKED_IN',
          checkout: state.workflow,
          settled: state.settled,
          lateSurcharge: state.lateSurcharge,
        },
      };
    if (queryKey[0] === 'booking')
      return {
        ...success,
        data: { id: 'b-1', code: 'BK26-0001', booker: { fullName: 'Khách' }, rooms: state.rooms },
      };
    // Folio, accounts and cash stay loading: the first step does not wait on money.
    return { ...success, isSuccess: false, isPending: true, data: undefined };
  },
}));
vi.mock('./checkout-chat', () => ({ CheckoutChat: 'CheckoutChat' }));
vi.mock('./checkout-inspection-report', () => ({ CheckoutInspectionReport: 'CheckoutInspectionReport' }));
vi.mock('./checkout-inspection-status', () => ({ CheckoutInspectionStatus: 'CheckoutInspectionStatus' }));
vi.mock('./checkout-extras-fields', () => ({ CheckoutExtrasFields: 'CheckoutExtrasFields' }));
import { BookingCheckoutDialog } from './booking-checkout-dialog';
import { CheckoutOverdue } from './checkout-overdue';
import { CheckoutLateChoice } from './checkout-late-choice';
type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
// A process log that takes every moment and shows nothing: the tests that look elsewhere need a port all the same.
const silent: CheckOutProcessPort = {
  openCase: async () => ({ caseId: 'case', created: true }),
  step: async () => undefined,
  abandon: async () => undefined,
};
const render = (processSteps: CheckOutProcessPort = silent, can: (code: string) => boolean = () => true) => {
  state.effects = [];
  state.cursor = 0;
  return nodes(
    BookingCheckoutDialog({
      processSteps,
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'staff',
      accommodationId: 'hotel',
      bookingId: 'b-1',
      timeZone: 'Asia/Ho_Chi_Minh',
      can,
      onClose: vi.fn(),
      renderSettlement: () => null,
    }),
  );
};
const heading = () => render().find((node) => node.type === 'InfoStrip')!.props.children;
const start = () => render().find((node) => node.type === 'FormSubmit')!.props.children;
beforeEach(() => {
  state.rooms = [{ id: 'row-1', status: 'IN_HOUSE', roomCode: '101', reservationId: 'row-1' }];
  state.selected = null;
  state.lateSurcharge = null;
  state.workflow = null;
  state.settled = false;
  state.kept = [];
  state.posted.mockReset();
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('names the rooms in house, and nothing after the dot when none is left', () => {
  expect(heading()).toBe('Trả toàn bộ đặt phòng · 101');
  state.rooms = [{ id: 'row-1', status: 'CHECKED_OUT', roomCode: '101', reservationId: 'row-1' }];
  expect(heading()).toBe('Trả toàn bộ đặt phòng');
});

const sentWorkflow = (extra: Record<string, unknown> = {}) => ({
  triggerSource: 'RECEPTION',
  initiatedAt: '2026-10-25T05:00:00Z',
  inspectionRequired: true,
  inspectionTaskIds: ['task-1'],
  ...extra,
});
const buttons = () => render().filter((node) => node.type === 'Button' && node.props.intent === 'outline');
const texts = () => render().flatMap((node) => (node.type === 'Text' ? [String(node.props.children)] : []));
const press = (name: string) =>
  render().find((node) => (node.type === 'Button' || node.type === 'FormSubmit') && node.props.children === name)!.props
    .onPress as () => void;

it('offers the inspection as the desk choice: send it, or skip it and go on, never blocked by it', () => {
  // Nothing chosen: a checkout that was never started and one a guest started both ask the desk.
  for (const workflow of [null, { ...sentWorkflow(), inspectionRequired: false, inspectionTaskIds: [] }]) {
    state.workflow = workflow;
    expect(texts()).toContain('Kiểm phòng (không bắt buộc)');
    expect(buttons().map((node) => node.props.children)).toContain('Gửi kiểm phòng');
    const skip = render().find((node) => node.type === 'FormSubmit')!;
    expect(skip.props.children).toBe('Bỏ qua');
    expect(skip.props.disabled).toBe(false);
  }
});

it('posts the chosen inspection step and starts nothing else', async () => {
  press('Gửi kiểm phòng')();
  expect(state.posted).toHaveBeenCalledWith({ bookingId: 'b-1', step: 'inspection-requested' });
  state.posted.mockClear();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const submit = render().find((node) => node.props.onSubmit)!.props.onSubmit as () => void;
  submit();
  expect(state.posted).toHaveBeenCalledWith({ bookingId: 'b-1', step: 'inspection-skipped' });
});

it('while the sent inspection is pending only the skip is offered, and it says it cancels the task', () => {
  state.workflow = sentWorkflow();
  expect(buttons().map((node) => node.props.children)).not.toContain('Gửi kiểm phòng');
  expect(render().find((node) => node.type === 'FormSubmit')!.props.children).toBe('Bỏ qua');
  expect(texts()).toContain('Bỏ qua sẽ hủy việc kiểm phòng đang chờ và chuyển sang phí phát sinh.');
});

it('a finished or skipped inspection has no inspection buttons, only the way on to the fees', () => {
  for (const workflow of [
    sentWorkflow({ inspectionCompletedAt: '2026-10-25T06:00:00Z' }),
    sentWorkflow({ inspectionRequired: false, inspectionTaskIds: [], inspectionSkippedAt: '2026-10-25T05:30:00Z' }),
  ]) {
    state.workflow = workflow;
    expect(buttons().map((node) => node.props.children)).not.toContain('Gửi kiểm phòng');
    expect(start()).toBe('Tiếp tục');
  }
  expect(texts()).toContain('Đã bỏ qua kiểm phòng');
});

it('shows each room left on past its check-out with the nights it owes in the fee step, and only there', () => {
  const room = (bookingRoomId: string, roomCode: string) => ({
    bookingRoomId,
    roomCode,
    tier: 'HOURLY',
    amount: 300000,
    overdue: {
      scheduledCheckOut: '2026-10-25T05:00:00Z',
      departureAt: '2026-10-27T08:00:00Z',
      lateMinutes: 180,
      lateAmount: 300000,
      nights: [{ date: '2026-10-25', amount: 1000000 }],
    },
  });
  state.lateSurcharge = { tier: 'HOURLY', amount: 600000, autoApplyToFolio: true, rooms: [room('r1', '101')] };
  expect(render().some((node) => node.type === CheckoutOverdue)).toBe(false);
  state.selected = 1;
  expect(
    render()
      .filter((node) => node.type === CheckoutOverdue)
      .map((node) => node.props.roomCode),
  ).toEqual([null]);
  state.lateSurcharge = {
    tier: 'HOURLY',
    amount: 600000,
    autoApplyToFolio: true,
    rooms: [room('r1', '101'), room('r2', '102')],
  };
  expect(
    render()
      .filter((node) => node.type === CheckoutOverdue)
      .map((node) => node.props.roomCode),
  ).toEqual(['101', '102']);
});

it('asks the desk to charge or waive a late surcharge nobody applied yet, in the fee step only', () => {
  state.lateSurcharge = { tier: 'HOURLY', amount: 300000, autoApplyToFolio: false, rooms: [] };
  expect(render().some((node) => node.type === CheckoutLateChoice)).toBe(false);
  state.selected = 1;
  expect(render().find((node) => node.type === CheckoutLateChoice)!.props.value).toBe('');
  state.lateSurcharge = { tier: 'HOURLY', amount: 300000, autoApplyToFolio: true, rooms: [] };
  expect(render().some((node) => node.type === CheckoutLateChoice)).toBe(false);
});

// What the dialog reports to the process log, as `open stay,stay` and `LIFECYCLE element[>next]` in the order it happens.
function reporting() {
  const log: string[] = [];
  const port: CheckOutProcessPort = {
    openCase: async ({ subject }) => {
      log.push(`open ${subject.id}`);
      return { caseId: `case-${subject.id}`, created: true };
    },
    step: async (caseId, event) => {
      log.push(
        `${caseId} ${event.lifecycle} ${event.elementId.replace('Task_', '')}${event.next ? `>${event.next.replace('Task_', '')}` : ''}`,
      );
    },
    abandon: async () => undefined,
  };
  const shown = async () => {
    // Without the folio permission the booking counts as settled when the server says so.
    const tree = render(port, (code) => code !== 'billing.folio.read');
    for (const effect of state.effects) effect();
    await new Promise((resolve) => setTimeout(resolve, 0));
    return tree;
  };
  return { log, shown };
}

it('begins the booking checkout as the desk for every room in house when the dialog is ready, once', async () => {
  state.rooms = [
    { id: 'row-1', status: 'IN_HOUSE', roomCode: '101', reservationId: 'row-1' },
    { id: 'row-2', status: 'CHECKED_OUT', roomCode: '102', reservationId: 'row-2' },
    { id: 'row-3', status: 'IN_HOUSE', roomCode: '103', reservationId: null },
  ];
  const { log, shown } = reporting();
  await shown();
  await shown();
  expect(log).toEqual([
    'open row-1',
    'open row-3',
    'case-row-1 START ReceptionInitiate',
    'case-row-3 START ReceptionInitiate',
  ]);
});

it('reports a step each time the desk is shown it, going back from payment aborts the invoice step', async () => {
  const { log, shown } = reporting();
  await shown();
  log.length = 0;
  state.selected = 1;
  await shown();
  state.selected = 2;
  await shown();
  state.selected = 1;
  await shown();
  state.selected = 0;
  await shown();
  expect(log).toEqual([
    'case-row-1 START SummarizeCharges',
    'case-row-1 START PrintInvoiceConfirm',
    'case-row-1 ATE_ABORT PrintInvoiceConfirm>SummarizeCharges',
    'case-row-1 START SummarizeCharges',
  ]);
});

it('reports the key only at the first tick, never at an untick', async () => {
  const { log, shown } = reporting();
  state.selected = 2;
  state.settled = true;
  const tick = async (value: boolean) => {
    const key = nodes(await shown()).find((node) => node.type === 'Checkbox')!;
    (key.props.onCheckedChange as (checked: boolean) => void)(value);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  await tick(true);
  await tick(false);
  await tick(true);
  expect(log.filter((line) => /ReturnKey|Finalize/.test(line))).toEqual([
    'case-row-1 START ReturnKey',
    'case-row-1 COMPLETE ReturnKey',
    'case-row-1 START FinalizeCheckout',
  ]);
});

it('reports nothing for a dialog that is not ready', async () => {
  const { log, shown } = reporting();
  state.rooms = [];
  await shown();
  expect(log).toEqual([]);
});
