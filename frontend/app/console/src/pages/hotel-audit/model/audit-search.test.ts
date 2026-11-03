import { describe, expect, it } from 'vitest';
import { auditSearchActions, normalizeAuditSearch } from './audit-search';

describe('audit search language', () => {
  it('folds Vietnamese accents, case and whitespace', () => {
    expect(normalizeAuditSearch('  ĐỔI   giá  ')).toBe('doi gia');
    expect(normalizeAuditSearch('Nhận tiền'.normalize('NFD'))).toBe('nhan tien');
  });
  it('matches displayed titles rather than internal action codes', () => {
    const actions = ['service.cash_received', 'booking.room_checked_in'];
    expect(auditSearchActions(' NHAN  TIEN ', actions, (key) => key)).toEqual(['service.cash_received']);
    expect(auditSearchActions('service.cash_received', actions, (key) => key)).toEqual([]);
    expect(auditSearchActions('', actions, (key) => key)).toEqual([]);
    expect(
      auditSearchActions('Receive cash', actions, (key) =>
        key === 'Nhận tiền bàn giao' ? 'Receive cash handover' : key,
      ),
    ).toEqual(['service.cash_received']);
  });
});
