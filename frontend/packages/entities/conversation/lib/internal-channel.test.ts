import { describe, expect, it } from 'vitest';
import { isInternalChannel } from './internal-channel';

describe('isInternalChannel', () => {
  it('is true for a channel that belongs to no task and no checkout', () => {
    expect(isInternalChannel({ taskId: null, checkoutReservationId: null })).toBe(true);
    expect(isInternalChannel({ taskId: null })).toBe(true);
  });

  it('is false for a task chat and for a guest checkout chat', () => {
    expect(isInternalChannel({ taskId: 'task', checkoutReservationId: null })).toBe(false);
    expect(isInternalChannel({ taskId: null, checkoutReservationId: 'reservation' })).toBe(false);
  });
});
