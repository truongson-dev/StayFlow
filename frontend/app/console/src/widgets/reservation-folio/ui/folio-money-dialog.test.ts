import * as React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { noDebtContact } from '@repo/entities/debt';
import { createHttpClient } from '@repo/shared/api';
const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], mutate: vi.fn(), realKeys: false }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useEffect: () => undefined,
  useRef: () => ({ current: null }),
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
    ['Button', 'FormField', 'Field', 'Input', 'Text', 'ToastNotice', 'YStack'].map((name) => [name, name]),
  ),
  Form: Object.assign(() => null, { Submit: 'FormSubmit' }),
  groupMoneyDraft: (text: string) => text,
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({
  ChoiceField: 'ChoiceField',
  DesktopOverlay: 'DesktopOverlay',
  DesktopOverlayClose: 'DesktopOverlayClose',
  useDraftChanges: () => true,
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key, intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', async () => {
  const { newIdempotencyKey } = await vi.importActual<typeof import('../../../shared/lib')>('../../../shared/lib');
  return {
    newIdempotencyKey: () => (state.realKeys ? newIdempotencyKey() : 'intent'),
    formatDateTime: String,
    paymentMethodLabels: {},
    requestError: String,
    serverFieldError: () => null,
  };
});
vi.mock('./receivable-party-field', () => ({ ReceivablePartyField: 'ReceivablePartyField' }));
type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
const dependencies = {
  client: createHttpClient({ baseUrl: 'https://api.test' }),
  queryClient: new QueryClient(),
  sessionScope: 'staff',
  getScope: () => 'staff',
  accommodationId: 'hotel',
};
beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.mutate.mockClear();
  state.realKeys = false;
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: () => ({ mutate: state.mutate, reset: vi.fn(), isPending: false }),
}));
import type { FolioAccount } from '@repo/entities/folio';
import type { ReceivablePartyDraft } from '@repo/features/transfer-folio-receivable';
import { FolioMoneyDialog, type FolioMoneyAction } from './folio-money-dialog';

const onAccount: FolioAccount = {
  folio: {
    id: 'folio',
    bookingId: null,
    status: 'OPEN',
    closedAt: null,
    subtotal: 100000,
    vat: 0,
    total: 100000,
    paid: 200000,
    balance: -100000,
    charges: [
      {
        id: 'room',
        type: 'ROOM',
        description: 'Tiền phòng 101',
        quantity: 1,
        unitAmount: 100000,
        amount: 100000,
        vatPercent: 0,
        vatAmount: 0,
        refType: 'RESERVATION',
        refId: 'room-1',
        originReservationId: 'room-1',
        createdBy: { type: 'STAFF', id: 'staff' },
        createdAt: '2026-10-22T00:00:00Z',
        updatedAt: '2026-10-22T00:00:00Z',
      },
    ],
    payments: [
      {
        id: 'payment',
        folioId: 'folio',
        kind: 'PAYMENT',
        method: 'CASH',
        amount: 200000,
        debtId: null,
        reference: null,
        note: null,
        cashEntryId: null,
        cashShiftId: null,
        receivedBy: { type: 'STAFF', id: 'staff' },
        paidAt: '2026-10-22T00:00:00Z',
      },
    ],
    transfers: [],
    createdAt: '2026-10-22T00:00:00Z',
    updatedAt: '2026-10-22T00:00:00Z',
  },
  rooms: [{ reservationId: 'room-1', kinds: ['STAY', 'SERVICE'] }],
};
const group = (balance: number): FolioAccount => ({
  folio: { ...onAccount.folio, balance },
  rooms: [
    { reservationId: 'room-1', kinds: ['STAY', 'SERVICE'] },
    { reservationId: 'room-2', kinds: ['STAY', 'SERVICE'] },
  ],
});
const render = (
  action: FolioMoneyAction,
  balance = -100000,
  account = { ...onAccount, folio: { ...onAccount.folio, balance } },
) => {
  state.cursor = 0;
  return nodes(
    FolioMoneyDialog({
      action,
      dependencies,
      account,
      accountLabel: 'Chi phí cả đoàn',
      roomId: 'room-1',
      roomLabel: (id) => `Phòng ${id}`,
      onClose: vi.fn(),
      onPending: vi.fn(),
    }),
  );
};
const field = (action: FolioMoneyAction, label: string, value: string, balance?: number, account?: FolioAccount) => {
  const node = render(action, balance, account).find(
    (item) => item.type === 'FormField' && item.props.label === label,
  )!;
  (node.props.onChange as (value: string) => void)(value);
};
const choosePayer = (party: ReceivablePartyDraft, balance: number) => {
  const node = render('receivable', balance).find((item) => item.type === 'ReceivablePartyField')!;
  (node.props.onChange as (party: ReceivablePartyDraft) => void)(party);
};
const choice = (action: FolioMoneyAction, label: string, balance: number, account: FolioAccount) =>
  render(action, balance, account).find((item) => item.type === 'ChoiceField' && item.props.label === label);
type FormModel = { submit: (onValid: () => void) => void; errors: Record<string, string> };
const form = (action: FolioMoneyAction, balance?: number, account?: FolioAccount) => {
  const tree = render(action, balance, account);
  const root = tree.find((item) => typeof item.props.onSubmit === 'function')!;
  return {
    model: root.props.form as FormModel,
    press: () => (root.props.form as FormModel).submit(root.props.onSubmit as () => void),
    action: tree.find((item) => item.type === 'FormSubmit' && item.props.children === 'Xác nhận')!,
  };
};

it('opens payment without randomUUID and reuses its key on retry while a new form gets a different key', () => {
  vi.stubGlobal('crypto', { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) });
  state.realKeys = true;
  field('payment', 'Số tiền (VND)', '100000', 100000);
  form('payment', 100000).press();
  form('payment', 100000).press();
  const first = state.mutate.mock.calls[0]![0].idempotencyKey;
  expect(typeof first).toBe('string');
  expect(state.mutate.mock.calls[1]![0].idempotencyKey).toBe(first);
  state.hooks = [];
  field('payment', 'Số tiền (VND)', '100000', 100000);
  form('payment', 100000).press();
  expect(state.mutate.mock.calls[2]![0].idempotencyKey).not.toBe(first);
});
it('keeps ordinary manual collection blank when no housekeeping cash is pending', () => {
  const amount = render('payment', 100000).find((node) => node.type === 'FormField' && node.props.name === 'amount')!;
  expect(amount.props.initialValue).toBe('');
});

it('blocks a receivable already open when service cash is pending, then requires the updated balance', () => {
  const pending = { ...onAccount, folio: { ...onAccount.folio, balance: 550000, pendingCashAmount: 50000 } };
  choosePayer({ mode: 'create', name: 'Công ty', contact: noDebtContact }, 550000);
  const blocked = form('receivable', 550000, pending);
  expect(blocked.action.props.disabled).toBe(true);
  blocked.press();
  expect(state.mutate).not.toHaveBeenCalled();
  pending.folio.pendingCashAmount = 0;
  pending.folio.balance = 500000;
  expect(form('receivable', 500000, pending).action.props.disabled).toBe(true);
  form('receivable', 500000, pending).press();
  expect(state.mutate).not.toHaveBeenCalled();
});
it.each(['CASH', 'BANK_TRANSFER'] as const)(
  'prefills only the amount still owed when housekeeping holds service cash, paid by %s',
  (method) => {
    const pending = {
      ...onAccount,
      folio: { ...onAccount.folio, total: 550000, paid: 0, balance: 550000, pendingCashAmount: 50000 },
    };
    const amount = render('payment', 550000, pending).find(
      (node) => node.type === 'FormField' && node.props.name === 'amount',
    )!;
    expect(amount.props.initialValue).toBe('500000');
    const picker = choice('payment', 'Phương thức', 550000, pending)!;
    (picker.props.onValueChange as (value: string) => void)(method);
    form('payment', 550000, pending).press();
    expect(state.mutate).toHaveBeenCalledWith(expect.objectContaining({ amount: 500000, method }), expect.any(Object));
  },
);
it('adds a fee as a positive amount and asks what it is before sending', () => {
  field('fee', 'Số tiền (VND)', '10000');
  expect(form('fee').action.props.disabled).toBe(false);
  form('fee').press();
  expect(state.mutate).not.toHaveBeenCalled();
  expect(form('fee').model.errors).toEqual({ reason: 'Nhập nội dung.' });
  field('fee', 'Nội dung', 'Giặt ủi');
  expect(form('fee').model.errors).toEqual({});
  form('fee').press();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ folioId: 'folio', reservationId: 'room-1', amount: 10000, reason: 'Giặt ủi' }),
    expect.any(Object),
  );
});
it('types a reduction as a positive amount and sends it as a reduction', () => {
  field('reduction', 'Số tiền (VND)', '10000');
  field('reduction', 'Nội dung', 'Giảm cho khách quen');
  form('reduction').press();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ amount: -10000, reason: 'Giảm cho khách quen' }),
    expect.any(Object),
  );
});
it('refuses a reduction typed as a negative number instead of turning it into a fee', () => {
  field('reduction', 'Số tiền (VND)', '-10000');
  field('reduction', 'Nội dung', 'Giảm');
  form('reduction').press();
  expect(state.mutate).not.toHaveBeenCalled();
});
it('names the room of every line on a shared account, starting on the room the desk has open', () => {
  const picker = choice('fee', 'Phòng', 0, group(0))!;
  expect(picker.props).toMatchObject({
    value: 'room-1',
    options: [
      { value: 'room-1', label: 'Phòng room-1' },
      { value: 'room-2', label: 'Phòng room-2' },
    ],
  });
  (picker.props.onValueChange as (value: string) => void)('room-2');
  field('fee', 'Số tiền (VND)', '10000', 0, group(0));
  field('fee', 'Nội dung', 'Giặt ủi', 0, group(0));
  form('fee', 0, group(0)).press();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ folioId: 'folio', reservationId: 'room-2' }),
    expect.any(Object),
  );
});
it('takes a payment for the whole group unless the desk names a room', () => {
  const account = group(100000);
  expect(choice('payment', 'Thu cho', 100000, account)?.props).toMatchObject({
    value: '',
    options: [
      { value: '', label: 'Cả đoàn' },
      { value: 'room-1', label: 'Phòng room-1' },
      { value: 'room-2', label: 'Phòng room-2' },
    ],
  });
  field('payment', 'Số tiền (VND)', '100000', 100000, account);
  form('payment', 100000, account).press();
  const [request] = state.mutate.mock.calls[0]!;
  expect(request).toMatchObject({ folioId: 'folio', amount: 100000, idempotencyKey: 'intent' });
  expect(request).not.toHaveProperty('reservationId');
});
it('asks no room on an account of one room', () => {
  expect(choice('payment', 'Thu cho', 100000, onAccount)).toBeUndefined();
  expect(choice('fee', 'Phòng', 100000, onAccount)).toBeUndefined();
  field('payment', 'Số tiền (VND)', '100000', 100000, onAccount);
  form('payment', 100000, onAccount).press();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ folioId: 'folio', reservationId: 'room-1' }),
    expect.any(Object),
  );
});
it('shows the account it acts on', () => {
  expect(
    render('payment', 100000).some((node) => node.type === 'Text' && node.props.children === 'Chi phí cả đoàn'),
  ).toBe(true);
});
it('asks for the payer and prevents transferring a stale outstanding balance', () => {
  expect(form('receivable', 100000).action.props.disabled).toBe(false);
  form('receivable', 100000).press();
  expect(state.mutate).not.toHaveBeenCalled();
  expect(form('receivable', 100000).model.errors).toEqual({ partyName: 'Chọn bên trả hoặc tạo bên mới.' });
  choosePayer({ mode: 'search', text: 'Công ty' }, 100000);
  expect(form('receivable', 100000).model.errors).toEqual({ partyName: 'Chọn bên trả hoặc tạo bên mới.' });
  choosePayer({ mode: 'create', name: 'Công ty', contact: noDebtContact }, 100000);
  expect(form('receivable', 100000).model.errors).toEqual({});
  expect(form('receivable', 90000).action.props.disabled).toBe(true);
  form('receivable', 90000).press();
  expect(state.mutate).not.toHaveBeenCalled();
});
it('sends a picked party with its contact and a new one with only what was typed', () => {
  const stored = { contactName: 'Chị Lan', contactPhone: '0905123456', contactEmail: null };
  choosePayer({ mode: 'picked', party: { name: 'Công ty A', ...stored, remaining: null } }, 100000);
  form('receivable', 100000).press();
  expect(state.mutate).toHaveBeenLastCalledWith(
    {
      folioId: 'folio',
      reservationId: 'room-1',
      idempotencyKey: 'intent',
      amount: 100000,
      partyName: 'Công ty A',
      contactName: 'Chị Lan',
      contactPhone: '0905123456',
    },
    expect.any(Object),
  );
  choosePayer({ mode: 'create', name: 'Công ty B', contact: { ...noDebtContact, contactEmail: 'b@b.vn' } }, 100000);
  form('receivable', 100000).press();
  expect(state.mutate).toHaveBeenLastCalledWith(
    {
      folioId: 'folio',
      reservationId: 'room-1',
      idempotencyKey: 'intent',
      amount: 100000,
      partyName: 'Công ty B',
      contactEmail: 'b@b.vn',
    },
    expect.any(Object),
  );
});
it('asks for a refund reason and rejects money above what this account can give back', () => {
  field('refund', 'Số tiền (VND)', '100001');
  field('refund', 'Lý do', 'Trả thừa');
  form('refund').press();
  expect(state.mutate).not.toHaveBeenCalled();
  expect(form('refund').model.errors).toEqual({
    amount: 'Số tiền hoàn vượt mức có thể hoàn. Nhập số không lớn hơn mức tối đa.',
  });
  field('refund', 'Số tiền (VND)', '100000');
  field('refund', 'Lý do', ' ');
  expect(form('refund').model.errors).toEqual({ reason: 'Nhập lý do hoàn tiền.' });
  field('refund', 'Lý do', 'Trả thừa');
  expect(form('refund').model.errors).toEqual({});
  form('refund').press();
  expect(state.mutate).toHaveBeenCalledOnce();
});

it.each(['0', '-1', '', 'abc'])(
  'explains invalid payment amount %s on press and clears it when corrected',
  (amount) => {
    field('payment', 'Số tiền (VND)', amount, 100000);
    const amountField = () =>
      render('payment', 100000).find((node) => node.type === 'FormField' && node.props.label === 'Số tiền (VND)')!;
    expect(amountField().props).toMatchObject({ name: 'amount' });
    expect(form('payment', 100000).model.errors).toEqual({});
    form('payment', 100000).press();
    expect(state.mutate).not.toHaveBeenCalled();
    expect(form('payment', 100000).model.errors).toEqual({ amount: 'Nhập số tiền nguyên lớn hơn 0 (VND).' });
    field('payment', 'Số tiền (VND)', '100000', 100000);
    expect(form('payment', 100000).model.errors).toEqual({});
    form('payment', 100000).press();
    expect(state.mutate).toHaveBeenCalledOnce();
  },
);
