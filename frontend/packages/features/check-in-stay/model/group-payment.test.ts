import { beforeEach, expect, it, vi } from 'vitest';
import type { BookingDetail } from '@repo/entities/booking';
import type { GroupPaymentMode } from '@repo/entities/checkin-group';

const hooks = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as unknown[],
  query: { enabled: false } as { enabled?: boolean; queryKey?: readonly unknown[] },
  folios: { data: undefined as { mode: string } | undefined, error: null as unknown, isLoading: false },
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) hooks.slots[index] = initial;
    return [
      hooks.slots[index],
      (next: unknown) => {
        hooks.slots[index] = next;
      },
    ];
  },
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: (options: typeof hooks.query) => {
    hooks.query = options;
    return { ...hooks.folios, refetch: vi.fn() };
  },
}));
import { useGroupPaymentMode } from './group-payment';

const room = (status: string) => ({ status }) as BookingDetail['rooms'][number];
const booking = (changes: { rooms?: string[]; folio?: null; folioLockedAt?: string } = {}) => {
  const { rooms = ['PENDING', 'PENDING'], ...rest } = changes;
  return {
    id: 'b-1',
    folio: { folioId: 'f-1' },
    folioLockedAt: null,
    ...rest,
    rooms: rooms.map(room),
  } as BookingDetail;
};
const d = { client: {} as never, sessionScope: 's', accommodationId: 'a' };
const render = (detail?: BookingDetail, declared?: GroupPaymentMode | null) => {
  hooks.cursor = 0;
  return useGroupPaymentMode(d, detail, declared);
};
beforeEach(() => {
  hooks.slots = [];
  hooks.folios = { data: undefined, error: null, isLoading: false };
});

it('asks a two-room group with nothing chosen, and invents no default', () => {
  const state = render(booking());
  expect(state).toMatchObject({ shown: true, locked: false, value: null, request: {} });
  expect(state.errors).toEqual({ paymentMode: { key: 'Vui lòng chọn một mục.' } });
  expect(hooks.query.enabled).toBe(false);
});

it('starts from the declared way of paying; the desk choice replaces it and is what is sent', () => {
  const declared = render(booking(), 'SEPARATE');
  expect(declared).toMatchObject({ value: 'SEPARATE', errors: {}, request: { paymentMode: 'SEPARATE' } });
  declared.choose('SHARED_STAY');
  const changed = render(booking(), 'SEPARATE');
  expect(changed).toMatchObject({ value: 'SHARED_STAY', request: { paymentMode: 'SHARED_STAY' } });
  changed.reset();
  expect(render(booking(), 'SEPARATE').value).toBe('SEPARATE');
});

it('stays out of the way of a booking that pays as one', () => {
  for (const detail of [
    undefined,
    booking({ rooms: ['PENDING'] }),
    // One of two rooms left: the backend splits on the rooms still sold.
    booking({ rooms: ['PENDING', 'CANCELLED'] }),
    booking({ rooms: ['PENDING', 'NO_SHOW'] }),
    // An external PMS hotel holds no folio, and a caller without billing.folio.read is told none.
    booking({ folio: null }),
  ]) {
    expect(render(detail)).toMatchObject({ shown: false, locked: false, errors: {}, request: {} });
  }
});

it('reads a locked way of paying from the folios and sends nothing, whatever was declared', () => {
  hooks.folios = { data: { mode: 'SEPARATE' }, error: null, isLoading: false };
  const locked = booking({ folioLockedAt: '2026-11-01T07:00:00Z', rooms: ['IN_HOUSE', 'PENDING'] });
  expect(render(locked, 'SHARED_ALL')).toMatchObject({
    shown: true,
    locked: true,
    value: 'SEPARATE',
    errors: {},
    request: {},
  });
  expect(hooks.query.enabled).toBe(true);
  expect(hooks.query.queryKey).toContain('b-1');
});

it('never blocks a check-in on a locked way of paying that failed to load', () => {
  const failure = new Error('offline');
  hooks.folios = { data: undefined, error: failure, isLoading: false };
  const state = render(booking({ folioLockedAt: '2026-11-01T07:00:00Z' }));
  expect(state).toMatchObject({ locked: true, value: null, loadError: failure, errors: {}, request: {} });
});
