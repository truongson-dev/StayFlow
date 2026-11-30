import { describe, expect, it } from 'vitest';
import type { GuestItem } from '@repo/entities/guest-minimart';
import {
  changeGuestSelection,
  guestCartIssues,
  GuestCartSelectionError,
  mergeGuestSelection,
  type GuestCart,
} from '../index';

const item = (id = 'cola', changes: Partial<GuestItem> = {}): GuestItem => ({
  id,
  name: id,
  type: 'GOODS',
  group: 'MINIBAR',
  unit: 'lon',
  price: 22000,
  remaining: 5,
  ...changes,
});
const many = (count: number): GuestCart => Object.fromEntries(Array.from({ length: count }, (_, i) => [`i${i}`, 1]));

describe('guest selection and cart reconciliation', () => {
  it('reserves quantities already in the cart when selecting stock', () => {
    const cart = { cola: 3 };
    const selected = changeGuestSelection({}, cart, item(), 4);
    expect(selected).toEqual({ cola: 2 });
    expect(changeGuestSelection(selected, cart, item(), 1)).toBe(selected);
    expect(changeGuestSelection(selected, cart, item(), -1)).toEqual({ cola: 1 });
    expect(changeGuestSelection(selected, cart, item(), -9)).toEqual({});
    expect(cart).toEqual({ cola: 3 });
  });

  it('allows services and goods with unknown stock while keeping zero quantities out', () => {
    const service = item('spa', { type: 'SERVICE', remaining: 0 });
    const ample = item('water', { remaining: null });
    const selection = changeGuestSelection({ spa: 2 }, { spa: 1000 }, service, 1000);
    expect(selection).toEqual({ spa: 1002 });
    expect(changeGuestSelection(selection, { water: 500 }, ample, 1000)).toEqual({ spa: 1002, water: 1000 });
    expect(guestCartIssues({ spa: 1002, water: 1000 }, [service, ample])).toEqual([]);
    expect(changeGuestSelection({}, {}, item('sold-out', { remaining: 0 }), 1)).toEqual({});
    expect(changeGuestSelection(selection, {}, service, 0.5)).toBe(selection);
  });

  it('counts the union of selected and cart lines, refusing only a new 101st item', () => {
    const cart = many(99);
    const selection = { i0: 2, i99: 1 };
    expect(changeGuestSelection(selection, cart, item('i100'), 1)).toBe(selection);
    expect(changeGuestSelection(selection, cart, item('i0'), 1)).toEqual({ i99: 1, i0: 3 });
    expect(changeGuestSelection(selection, cart, item('i99'), -1)).toEqual({ i0: 2 });
    expect(changeGuestSelection({}, cart, item('i99'), 1)).toEqual({ i99: 1 });
  });

  it('reports stale stock and missing catalog lines without losing either draft', () => {
    const cart = { cola: 3, gone: 2, ignored: 0 };
    const selection = { cola: 2, gone: 1 };
    expect(guestCartIssues(cart, [item('cola', { remaining: 4 })], selection)).toEqual([
      { kind: 'stock', itemId: 'cola', requested: 5, available: 4 },
      { kind: 'unavailable', itemId: 'gone', requested: 3 },
    ]);
    expect(() => mergeGuestSelection(cart, selection, [item('cola', { remaining: 4 })])).toThrow(
      GuestCartSelectionError,
    );
    try {
      mergeGuestSelection(cart, selection, [item('cola', { remaining: 4 })]);
    } catch (error) {
      expect((error as GuestCartSelectionError).issues).toEqual(
        guestCartIssues(cart, [item('cola', { remaining: 4 })], selection),
      );
    }
    expect(cart).toEqual({ cola: 3, gone: 2, ignored: 0 });
    expect(selection).toEqual({ cola: 2, gone: 1 });
  });

  it('rejects an over-limit merge atomically even when each draft has at most 100 lines', () => {
    const cart = many(100);
    const catalog = Array.from({ length: 101 }, (_, i) => item(`i${i}`));
    expect(guestCartIssues(cart, catalog, { i0: 2, i100: 1 })).toEqual([
      { kind: 'limit', itemId: null, requested: 101, available: 100 },
    ]);
    expect(() => mergeGuestSelection(cart, { i100: 1 }, catalog)).toThrow(GuestCartSelectionError);
    expect(Object.keys(cart)).toHaveLength(100);
  });

  it('merges exact quantities in one result and leaves both inputs unchanged', () => {
    const cart = { cola: 2, spa: 3 };
    const selection = { cola: 3, water: 2, ignored: 0 };
    expect(mergeGuestSelection(cart, selection, [item(), item('spa'), item('water')])).toEqual({
      cola: 5,
      spa: 3,
      water: 2,
    });
    expect(cart).toEqual({ cola: 2, spa: 3 });
    expect(selection).toEqual({ cola: 3, water: 2, ignored: 0 });
  });
});
