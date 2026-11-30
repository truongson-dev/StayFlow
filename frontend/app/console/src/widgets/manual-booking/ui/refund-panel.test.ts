import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], mutate: vi.fn() }));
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
vi.mock('@/shared/lib', () => ({
  newIdempotencyKey: () => 'intent',
  formatDateTime: String,
  paymentMethodLabels: {},
  requestError: String,
}));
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
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: () => ({ mutate: state.mutate, reset: vi.fn(), isPending: false }),
  useQuery: () => ({
    data: {
      folios: [
        {
          folio: {
            id: 'folio',
            balance: -100000,
            paid: 200000,
            payments: [{ kind: 'PAYMENT', method: 'CASH', amount: 200000, debtId: null }],
            transfers: [],
          },
          rooms: [],
        },
      ],
    },
  }),
}));
import { RefundPanel } from './refund-panel';
const render = () => {
  state.cursor = 0;
  return nodes(RefundPanel({ dependencies, bookingId: 'booking', timeZone: 'Asia/Ho_Chi_Minh', onPending: vi.fn() }));
};
const field = (label: string, value: string) => {
  const node = render().find((item) => item.type === 'Field' && item.props.label === label)!;
  const input = (node.props.children as (props: { id: string }) => Node)({ id: 'input' });
  (input.props.onChangeText as (value: string) => void)(value);
};
type FormNode = { submit: (onValid: () => void) => void; errors: Record<string, string> };
const form = () => {
  const root = render().find((item) => typeof item.props.onSubmit === 'function')!;
  return { model: root.props.form as FormNode, onSubmit: root.props.onSubmit as () => void };
};
const submit = () => {
  const { model, onSubmit } = form();
  model.submit(onSubmit);
};
it('keeps the action enabled, shows each refund problem on its field and submits to the account it shows', () => {
  const action = render().find((item) => item.type === 'FormSubmit')!;
  expect(action.props.children).toBe('Ghi nhận hoàn tiền');
  expect(action.props.disabled).toBeUndefined();
  field('Số tiền hoàn', '100000');
  field('Lý do hoàn tiền', 'Hoàn khoản trả thừa');
  submit();
  expect(state.mutate).not.toHaveBeenCalled();
  expect(form().model.errors).toEqual({ source: 'Chọn nguồn hoàn tiền.' });
  const source = render().find((item) => item.type === 'ChoiceField' && item.props.label === 'Nguồn hoàn tiền')!;
  expect(source.props).toMatchObject({ value: '', name: 'source' });
  (source.props.onValueChange as (value: string) => void)('ordinary');
  field('Số tiền hoàn', '100001');
  submit();
  expect(state.mutate).not.toHaveBeenCalled();
  expect(form().model.errors).toEqual({
    amount: 'Số tiền hoàn vượt mức có thể hoàn. Nhập số không lớn hơn mức tối đa.',
  });
  field('Số tiền hoàn', '100000');
  field('Lý do hoàn tiền', ' ');
  expect(form().model.errors).toEqual({ reason: 'Nhập lý do hoàn tiền.' });
  submit();
  expect(state.mutate).not.toHaveBeenCalled();
  field('Lý do hoàn tiền', 'Hoàn khoản trả thừa');
  expect(form().model.errors).toEqual({});
  submit();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ folioId: 'folio', amount: 100000, method: 'CASH', reason: 'Hoàn khoản trả thừa' }),
    expect.any(Object),
  );
});
