import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryObserver, type MutationObserverOptions } from '@tanstack/react-query';
import { managedReservationQueryOptions, type ManagedReservation } from '@repo/entities/reservation';
import type { ExtendReservationInput } from '@repo/features/extend-reservation';
import { createHttpClient } from '@repo/shared/api';
import type { FormModel } from '@di/ui';

type ReactQueryModule = typeof import('@tanstack/react-query');
type UiModule = typeof import('@di/ui');

const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  queryClient: null as QueryClient | null,
  pending: null as Promise<unknown> | null,
  unsubscribe: [] as (() => void)[],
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
vi.mock('@tanstack/react-query', async (original) => {
  const actual = await original<ReactQueryModule>();
  return {
    ...actual,
    useQuery: () => ({ data: [], isPending: false, isError: false }),
    // Keep TanStack's real success/refetch/callback order; only the React hook binding is replaced.
    useMutation: (options: MutationObserverOptions<ManagedReservation, Error, ExtendReservationInput>) => {
      const [observer] = React.useState(() => {
        const result = new actual.MutationObserver(state.queryClient!, options);
        state.unsubscribe.push(result.subscribe(() => undefined));
        return result;
      });
      observer.setOptions(options);
      return {
        ...observer.getCurrentResult(),
        mutate: (input: ExtendReservationInput, callbacks?: Parameters<typeof observer.mutate>[1]) => {
          state.pending = observer.mutate(input, callbacks).catch(() => undefined);
        },
      };
    },
  };
});
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    ['Button', 'Field', 'FormSection', 'Input', 'LoadFailedState', 'ChoicePicker', 'Text', 'ToastNotice'].map(
      (name) => [name, name],
    ),
  ),
  Form: Object.assign(() => null, { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<UiModule>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({
  ChoiceField: 'ChoiceField',
  DesktopOverlay: 'DesktopOverlay',
  DesktopOverlayClose: 'DesktopOverlayClose',
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key, intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', () => ({ formatDateTime: String, requestError: () => ({ key: 'Request failed' }) }));
vi.mock('./stay-time-fields', () => ({ StayTimeFields: 'StayTimeFields' }));
import { ChangeReservationDialog } from './change-reservation-dialog';

const stay: ManagedReservation = {
  id: 'stay',
  bookingId: null,
  code: 'AB12CD34',
  status: 'IN_HOUSE',
  roomId: 'room',
  roomCode: '101',
  roomTypeId: 'type',
  roomTypeName: 'Standard',
  ratePlan: 'DAY',
  checkIn: '2026-11-15T07:00:00Z',
  checkOut: '2026-11-20T05:00:00Z',
  checkedOutAt: null,
  overdue: false,
  occupants: [],
  price: null,
};
type Node = { type: unknown; props: Record<string, unknown> & { children?: unknown; footer?: unknown } };
const nodes = (value: unknown): Node[] => {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children), ...nodes(node.props.footer)];
};
function open({ reject = false } = {}) {
  let current = stay;
  let remote = stay;
  let closed = false;
  const posts: unknown[] = [];
  const refreshErrors: (string | undefined)[] = [];
  const onClose = vi.fn(() => {
    closed = true;
  });
  const onChanged = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  state.queryClient = queryClient;
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (_url, init) => {
      if (init?.method === 'POST') {
        const input = JSON.parse(String(init.body)) as { checkOut: string };
        posts.push(input);
        if (reject)
          return Response.json({ code: 'BOOKING_INVALID_INPUT', params: { field: 'checkOut' } }, { status: 400 });
        remote = { ...remote, checkOut: input.checkOut };
      }
      return Response.json(remote);
    },
  });
  const render = () => {
    state.cursor = 0;
    return ChangeReservationDialog({
      action: { kind: 'extend', reservationId: stay.id },
      kind: 'extend',
      stay: current,
      deps: { client, queryClient, sessionScope: 'staff', accommodationId: 'hotel' },
      timeZone: 'Asia/Ho_Chi_Minh',
      can: () => true,
      onClose,
      onChanged,
    }) as React.ReactElement<{ form: FormModel<'checkOut'>; onSubmit: () => void }>;
  };
  const query = new QueryObserver(queryClient, {
    ...managedReservationQueryOptions(client, 'staff', 'hotel', stay.id),
    initialData: stay,
    staleTime: Infinity,
  });
  state.unsubscribe.push(
    query.subscribe((result) => {
      if (result.data) current = result.data;
      if (!closed) refreshErrors.push(render().props.form.error('checkOut'));
    }),
  );
  const submit = () => {
    const { form, onSubmit } = render().props;
    form.submit(onSubmit);
  };
  const date = (value: string) => {
    const field = nodes(render()).find((node) => node.type === 'StayTimeFields')!;
    (field.props.onDate as (value: string) => void)(value);
  };
  const refresh = async (checkOut: string) => {
    remote = { ...remote, checkOut };
    await query.refetch();
  };
  return { render, date, submit, refresh, latest: () => current, posts, refreshErrors, onClose, onChanged };
}

beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T07:00:00Z'));
  state.cursor = 0;
  state.hooks = [];
  state.pending = null;
});
afterEach(() => {
  state.unsubscribe.splice(0).forEach((unsubscribe) => unsubscribe());
  state.queryClient?.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('blocks unchanged and earlier departures, then clears the error when the draft becomes valid', async () => {
  const ui = open();
  const focus = vi.fn();
  ui.render().props.form.scope.register('checkOut', { focus });
  expect(ui.render().props.form.error('checkOut')).toBeUndefined();
  for (const date of ['2026-11-20', '2026-11-19']) {
    ui.date(date);
    ui.submit();
    expect(ui.render().props.form.error('checkOut')).toBe(
      'Giờ trả phòng mới phải sau giờ trả phòng hiện tại và sau thời điểm này.',
    );
  }
  await expect.poll(() => focus.mock.calls.length).toBe(2);
  expect(ui.posts).toEqual([]);
  ui.date('2026-11-21');
  expect(ui.render().props.form.error('checkOut')).toBeUndefined();
});

it('does not show a validation error when a successful extension refreshes the current departure', async () => {
  const ui = open();
  ui.date('2026-11-21');
  ui.submit();
  await state.pending;
  expect(ui.posts).toEqual([{ checkOut: '2026-11-21T12:00:00+07:00' }]);
  expect(ui.onClose).toHaveBeenCalledOnce();
  expect(ui.onChanged).toHaveBeenCalledWith('stay');
  expect(ui.latest().checkOut).toBe('2026-11-21T12:00:00+07:00');
  expect(ui.refreshErrors.filter(Boolean)).toEqual([]);
});

it('keeps a rejected extension open and preserves its draft for correction', async () => {
  const ui = open({ reject: true });
  ui.date('2026-11-21');
  ui.submit();
  await state.pending;
  expect(ui.onClose).not.toHaveBeenCalled();
  expect(ui.onChanged).not.toHaveBeenCalled();
  const tree = nodes(ui.render());
  expect(tree.find((node) => node.type === 'StayTimeFields')?.props.date).toBe('2026-11-21');
  expect(tree.some((node) => node.type === 'ToastNotice')).toBe(true);
});

it('still validates against a departure changed by another operator before submit', async () => {
  const ui = open();
  ui.date('2026-11-21');
  await ui.refresh('2026-11-22T05:00:00Z');
  ui.render().props.form.scope.register('checkOut', { focus: vi.fn() });
  ui.submit();
  expect(ui.render().props.form.error('checkOut')).toBeTruthy();
  expect(ui.posts).toEqual([]);
});
