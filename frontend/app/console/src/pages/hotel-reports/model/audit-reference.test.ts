import { describe, expect, it } from 'vitest';
import type { NightAuditItem } from '@repo/entities/report';
import { auditCoverageState, auditItemKey, auditReference } from './audit-reference';

const item = (extra: Partial<NightAuditItem> = {}): NightAuditItem => ({
  kind: 'OVERDUE_CHECKOUT',
  roomId: 'r',
  roomCode: '101',
  bookingId: null,
  bookingCode: null,
  reservationId: null,
  reservationCode: null,
  referenceId: null,
  since: null,
  ...extra,
});

describe('actual stay references and historical confidence', () => {
  it('routes native and booked admitted stays through their actual Reservation identity', () => {
    expect(auditReference(item({ reservationId: 'native', reservationCode: 'RS000001' }))).toEqual({
      kind: 'reservation',
      id: 'native',
      code: 'RS000001',
    });
    expect(
      auditReference(
        item({ reservationId: 'stay', reservationCode: 'RS000002', bookingId: 'booking', bookingCode: 'BK-1' }),
      ),
    ).toEqual({ kind: 'reservation', id: 'stay', code: 'RS000002' });
    expect(auditReference(item({ bookingId: 'booking', bookingCode: 'BK-1' }))).toEqual({
      kind: 'booking',
      id: 'booking',
      code: 'BK-1',
    });
    expect(auditReference(item())).toBeUndefined();
  });
  it('keeps separate native rows distinct and never infers complete history from an older server', () => {
    expect(auditItemKey(item({ reservationId: 'one' }))).not.toBe(auditItemKey(item({ reservationId: 'two' })));
    expect(auditCoverageState(undefined)).toBe('unknown');
    expect(auditCoverageState(false)).toBe('incomplete');
    expect(auditCoverageState(true)).toBe('complete');
  });
});
