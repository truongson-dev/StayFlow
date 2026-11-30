import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { QueryClient } from '@tanstack/react-query';
const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  mutate: vi.fn(),
  rooms: [] as { reservationId: string | null; roomCode: string | null; status: string }[],
  bookingFailed: false,
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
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
    [
      'LoadFailedState',
      'ToastNotice',
      'Button',
      'Checkbox',
      'FieldGroup',
      'FormScope',
      'FormField',
      'FieldLabel',
      'FormSection',
      'Input',
      'Label',
      'Text',
      'XStack',
      'YStack',
      'Plus',
      'Trash2',
    ].map((name) => [name, name]),
  ),
  Form: Object.assign(() => null, { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({
  ChoiceField: 'ChoiceField',
  DesktopOverlay: 'DesktopOverlay',
  DesktopOverlayClose: 'DesktopOverlayClose',
  SelectField: 'SelectField',
  useDraftChanges: () => true,
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) =>
      values.reduce<string>((text, value) => text.replace(/\{\d\}/, String(value)), key),
    message: (value: { key: string }) => value.key,
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', () => ({
  itemGroupLabels: {},
  newIdempotencyKey: () => 'intent',
  paymentMethodLabels: {},
  requestError: String,
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: () => ({ mutate: state.mutate, reset: vi.fn(), isPending: false }),
  useQuery: ({ queryKey, enabled }: { queryKey: unknown[]; enabled?: boolean }) => {
    const text = JSON.stringify(queryKey);
    if (text.includes('CHECKED_IN'))
      return {
        isSuccess: true,
        isError: false,
        data: { items: [{ id: 'booking', code: 'DR-1', guestName: 'Minh Anh' }] },
      };
    if (enabled && text.includes('"booking"'))
      return state.bookingFailed
        ? { isSuccess: false, isError: true, refetch: vi.fn() }
        : { isSuccess: true, isError: false, data: { rooms: state.rooms } };
    return { isSuccess: false, isError: false, isPending: false };
  },
}));
import { ServiceOrderCreator } from './service-order-creator';

type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
const deps = {
  client: createHttpClient({ baseUrl: 'https://api.test' }),
  queryClient: new QueryClient(),
  sessionScope: 'staff',
  getScope: () => 'staff',
  accommodationId: 'hotel',
};
const item = { id: 'water', name: 'Nước suối', price: 20000 };
const render = () => {
  state.cursor = 0;
  return nodes(
    ServiceOrderCreator({
      deps,
      catalog: [item] as never,
      catalogState: 'ready',
      canChargeBooking: true,
      onClose: vi.fn(),
    }),
  );
};
const choice = (label: string) => render().find((node) => node.type === 'ChoiceField' && node.props.label === label);
const choose = (label: string, value: string) => (choice(label)!.props.onValueChange as (next: string) => void)(value);
const submit = () => {
  const root = render().find((node) => typeof node.props.onSubmit === 'function')!;
  (root.props.form as { submit: (onValid: () => void) => void }).submit(root.props.onSubmit as () => void);
};
const addLine = () => {
  const adder = render().find((node) => node.type === 'SelectField')!;
  (adder.props.onValueChange as (next: string) => void)('water');
  (
    render().find((node) => Array.isArray(node.props.children) && node.props.children.includes('Thêm'))!.props
      .onPress as () => void
  )();
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.mutate.mockClear();
  state.bookingFailed = false;
  state.rooms = [
    { reservationId: 'stay-201', roomCode: '201', status: 'IN_HOUSE' },
    { reservationId: 'stay-305', roomCode: '305', status: 'IN_HOUSE' },
    { reservationId: null, roomCode: null, status: 'PENDING' },
  ];
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('charges the room the desk names on a booking of several rooms', () => {
  choose('Đặt phòng đang ở', 'booking');
  expect(choice('Phòng tính tiền')!.props.options).toEqual([
    { value: '', label: 'Chọn phòng đang ở' },
    { value: 'stay-201', label: 'Phòng 201' },
    { value: 'stay-305', label: 'Phòng 305' },
  ]);
  addLine();
  submit();
  expect(state.mutate).not.toHaveBeenCalled();
  choose('Phòng tính tiền', 'stay-305');
  submit();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ charge: 'RESERVATION', reservationId: 'stay-305', bookingId: 'booking' }),
    expect.anything(),
  );
});

it('keeps a booking of one room charged to the booking', () => {
  state.rooms = [{ reservationId: 'stay-201', roomCode: '201', status: 'IN_HOUSE' }];
  choose('Đặt phòng đang ở', 'booking');
  expect(choice('Phòng tính tiền')).toBeUndefined();
  addLine();
  submit();
  expect(state.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ charge: 'BOOKING', bookingId: 'booking' }),
    expect.anything(),
  );
});

it('forgets the named room when the desk picks another booking', () => {
  choose('Đặt phòng đang ở', 'booking');
  choose('Phòng tính tiền', 'stay-305');
  choose('Đặt phòng đang ở', 'booking');
  expect(choice('Phòng tính tiền')!.props.value).toBe('');
});

it('waits and offers a retry when the booking cannot be read, instead of charging the wrong way', () => {
  state.bookingFailed = true;
  choose('Đặt phòng đang ở', 'booking');
  const tree = render();
  expect(tree.find((node) => node.type === 'FormSubmit')!.props.disabled).toBe(true);
  expect(tree.find((node) => node.type === 'LoadFailedState')!.props.message).toBe('Chưa tải được đặt phòng.');
});
