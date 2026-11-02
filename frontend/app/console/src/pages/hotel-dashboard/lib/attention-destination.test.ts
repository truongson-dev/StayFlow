import { describe, expect, it } from 'vitest';
import { attentionDestination } from './attention-destination';

const native = true;
const context = { accommodationId: 'hotel/a', date: '2026-11-11', today: '2026-11-11', taskConsole: true };

describe('dashboard attention drilldown', () => {
  it('opens only an existing section the actor can read', () => {
    const bookingOnly = (permission: string) => permission === 'booking.booking.read';
    expect(attentionDestination('ARRIVING', bookingOnly, native, context)).toBe(
      '/hotel/bookings?attention=arriving&accommodationId=hotel%2Fa',
    );
    expect(attentionDestination('DEBTS_UNSETTLED', bookingOnly, native)).toBeUndefined();
    expect(attentionDestination('STOCK_LOW', bookingOnly, native)).toBeUndefined();
    expect(
      attentionDestination('DEBTS_UNSETTLED', (permission) => permission === 'finance.debt.read', native, context),
    ).toBe('/hotel/finance/debts?attention=unsettled&accommodationId=hotel%2Fa');
    expect(
      attentionDestination('STOCK_LOW', (permission) => permission === 'inventory.item.read', native, context),
    ).toBe('/hotel/inventory?attention=low-stock&accommodationId=hotel%2Fa&date=2026-11-11');
  });

  it('opens actual stays for departures and overdue rooms without a Booking-only permission fallback', () => {
    const staysOnly = (permission: string) => permission === 'reservation.reservation.read';
    expect(attentionDestination('DEPARTING', staysOnly, native)).toBe('/hotel/reservations?status=due-out');
    expect(attentionDestination('OVERDUE', staysOnly, native)).toBe('/hotel/reservations?status=overdue');
    expect(
      attentionDestination('OVERDUE', (permission) => permission === 'booking.booking.read', native),
    ).toBeUndefined();
    expect(attentionDestination('ARRIVING', staysOnly, native)).toBeUndefined();
  });

  it('offers no fallback destination without an effective read grant', () => {
    for (const key of ['UNKNOWN']) expect(attentionDestination(key, () => true, native)).toBeUndefined();
    expect(attentionDestination('ARRIVING', () => false, native)).toBeUndefined();
  });

  it('offers no drilldown into a tab an external-PMS hotel only sees explained, but keeps the open ones', () => {
    const all = () => true;
    for (const key of ['DEPARTING', 'OVERDUE', 'DEBTS_UNSETTLED', 'STOCK_LOW'])
      expect(attentionDestination(key, all, !native)).toBeUndefined();
    expect(attentionDestination('ARRIVING', all, !native, context)).toBe(
      '/hotel/bookings?attention=arriving&accommodationId=hotel%2Fa',
    );
    expect(attentionDestination('RESERVED', all, !native, context)).toBe(
      '/hotel/bookings?attention=reserved&accommodationId=hotel%2Fa',
    );
  });

  it('never labels current stock as historical or invents a hotel scope', () => {
    expect(attentionDestination('STOCK_LOW', () => true, native, { ...context, date: '2026-11-10' })).toBe(
      '/hotel/reports?attention=low-stock&accommodationId=hotel%2Fa&date=2026-11-10',
    );
    expect(
      attentionDestination('STOCK_LOW', (p) => p === 'inventory.item.read', native, { ...context, date: '2026-11-10' }),
    ).toBeUndefined();
    expect(attentionDestination('STOCK_LOW', () => true, native)).toBeUndefined();
    expect(attentionDestination('RESERVED', () => true, native, { ...context, accommodationId: '' })).toBeUndefined();
  });

  it.each(['Owner', 'Manager', 'Receptionist', 'Accountant', 'custom'])(
    'uses effective target rights for %s, never its role name',
    () => {
      for (const [key, permission] of [
        ['RESERVED', 'booking.booking.read'],
        ['ARRIVING', 'booking.booking.read'],
        ['DEBTS_UNSETTLED', 'finance.debt.read'],
        ['STOCK_LOW', 'inventory.item.read'],
      ]) {
        expect(attentionDestination(key!, (code) => code === permission, native, context)).toBeDefined();
        expect(
          attentionDestination(key!, (code) => code === 'reporting.dashboard.read', native, context),
        ).toBeUndefined();
      }
    },
  );
});

it('task drilldowns keep existing task-read authorization in both PMS modes', () => {
  for (const mode of [true, false]) {
    expect(attentionDestination('HOUSEKEEPING_OPEN', (p) => p === 'task.task.read', mode, context)).toBe(
      '/hotel/tasks?accommodationId=hotel%2Fa&category=house-keeping&status=open',
    );
    expect(attentionDestination('MAINTENANCE_OPEN', (p) => p === 'task.task.read', mode, context)).toBe(
      '/hotel/tasks?accommodationId=hotel%2Fa&category=maintenance&status=open',
    );
    expect(
      attentionDestination('HOUSEKEEPING_OPEN', (p) => p === 'reporting.dashboard.read', mode, context),
    ).toBeUndefined();
  }
});

it('keeps task tiles as counts for a task reader the Console task workspace would turn away', () => {
  const worker = { ...context, taskConsole: false };
  const all = () => true;
  expect(attentionDestination('HOUSEKEEPING_OPEN', all, native, worker)).toBeUndefined();
  expect(attentionDestination('MAINTENANCE_OPEN', all, native, worker)).toBeUndefined();
  expect(attentionDestination('RESERVED', all, native, worker)).toBe(
    '/hotel/bookings?attention=reserved&accommodationId=hotel%2Fa',
  );
});
