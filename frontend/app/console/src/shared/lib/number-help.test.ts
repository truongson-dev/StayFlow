import { describe, expect, it } from 'vitest';
import {
  businessStateHelp,
  dashboardExceptionHelp,
  nightAuditKindHelp,
  numberHelp,
  type NumberHelpKey,
} from './number-help';

const identity = (key: string) => key;
const keys = [
  'occupancy',
  'adr',
  'revpar',
  'revenue',
  'discount',
  'fees',
  'debtRemaining',
  'closeRoomOccupancy',
] as const satisfies readonly NumberHelpKey[];

describe('number help', () => {
  it('gives every figure one plain sentence and one worked example', () => {
    for (const key of keys) {
      const { meaning, example } = numberHelp(key, identity);
      expect(meaning.length, key).toBeGreaterThan(10);
      expect(meaning.endsWith('.'), key).toBe(true);
      expect(example?.startsWith('Ví dụ: '), key).toBe(true);
    }
  });

  it('translates both lines through the caller', () => {
    expect(numberHelp('adr', (text) => `«${text}»`).meaning.startsWith('«')).toBe(true);
    expect(numberHelp('adr', (text) => `«${text}»`).example?.endsWith('»')).toBe(true);
  });

  it('keeps the approved ADR wording', () => {
    expect(numberHelp('adr', identity).example).toBe('Ví dụ: 10 phòng-đêm thu 8.000.000 ₫ thì ADR là 800.000 ₫.');
  });

  it('explains every business state, attention card and night-audit check the backend sends', () => {
    for (const code of ['RESERVED', 'ARRIVING', 'DEPARTING', 'OVERDUE'])
      expect(businessStateHelp(code, identity), code).toBeDefined();
    for (const code of ['HOUSEKEEPING_OPEN', 'MAINTENANCE_OPEN', 'DEBTS_UNSETTLED', 'STOCK_LOW'])
      expect(dashboardExceptionHelp(code, identity), code).toBeDefined();
    for (const code of [
      'OCCUPIED_NO_GUEST',
      'AVAILABLE_WITH_GUEST',
      'HOUSEKEEPING_OVER_24H',
      'OVERDUE_CHECKOUT',
      'CASH_SHIFT_NOT_CLOSED',
      'EINVOICE_STUCK',
    ])
      expect(nightAuditKindHelp(code, identity), code).toBeDefined();
  });

  it('has no explanation for a code it does not know, rather than a wrong one', () => {
    expect(businessStateHelp('SOMETHING_NEW', identity)).toBeUndefined();
    expect(businessStateHelp('toString', identity)).toBeUndefined();
    expect(dashboardExceptionHelp('SOMETHING_NEW', identity)).toBeUndefined();
    expect(nightAuditKindHelp('SOMETHING_NEW', identity)).toBeUndefined();
  });
});
