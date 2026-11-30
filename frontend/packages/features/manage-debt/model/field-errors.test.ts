import { describe, expect, it } from 'vitest';
import { createContactInput, noDebtContact } from '@repo/entities/debt';
import { debtFieldErrors } from './field-errors';
import { createDebtInputSchema, updateContactInput, updateDebtInputSchema } from './manage-debt';

const debt = {
  kind: 'AR' as const,
  partyName: 'Công ty A',
  totalText: '100000',
  total: 100000,
  note: '',
  ...noDebtContact,
};

describe('debt field errors', () => {
  it('accepts a named debt with a positive total', () => {
    expect(debtFieldErrors(debt)).toEqual({});
    expect(debtFieldErrors({ ...debt, version: 3, note: 'Trả sau' })).toEqual({});
  });

  it('names the missing party by debt kind and explains the total', () => {
    expect(debtFieldErrors({ ...debt, kind: 'AP', partyName: ' ', totalText: '', total: null })).toEqual({
      partyName: { key: 'Nhập tên đối tác.' },
      total: { key: 'Nhập tổng tiền của khoản nợ.' },
    });
    expect(debtFieldErrors({ ...debt, partyName: '', totalText: '0', total: 0 })).toEqual({
      partyName: { key: 'Nhập tên khách hàng.' },
      total: { key: 'Số tiền không hợp lệ. Nhập số nguyên lớn hơn 0 (VND).' },
    });
    expect(debtFieldErrors({ ...debt, version: 1, totalText: 'abc', total: null }).total).toEqual({
      key: 'Số tiền không hợp lệ. Nhập số nguyên lớn hơn 0 (VND).',
    });
  });

  it('caps the party name and the note at the schema limits', () => {
    expect(debtFieldErrors({ ...debt, partyName: 'x'.repeat(161), note: 'x'.repeat(501) })).toEqual({
      partyName: { key: 'Tối đa {0} ký tự.', values: [160] },
      note: { key: 'Tối đa {0} ký tự.', values: [500] },
    });
    expect(debtFieldErrors({ ...debt, version: 1, note: 'x'.repeat(501) })).toEqual({
      note: { key: 'Tối đa {0} ký tự.', values: [500] },
    });
  });

  it('accepts a debt with no contact, a full one, or only some parts', () => {
    const contact = { contactName: 'Chị Lan', contactPhone: '0905 123 456', contactEmail: 'ketoan@abc.vn' };
    expect(debtFieldErrors({ ...debt, ...contact })).toEqual({});
    expect(debtFieldErrors({ ...debt, version: 2, ...contact })).toEqual({});
    expect(debtFieldErrors({ ...debt, contactPhone: '0905 123 456' })).toEqual({});
    expect(debtFieldErrors({ ...debt, version: 2, contactName: ' ', contactEmail: '  ' })).toEqual({});
  });

  it('refuses a contact email that is not an address and a contact too long, each on its own field', () => {
    for (const version of [undefined, 4]) {
      expect(debtFieldErrors({ ...debt, version, contactEmail: 'not an address' })).toEqual({
        contactEmail: { key: 'Nhập email hợp lệ, ví dụ ten@congty.vn.' },
      });
      expect(debtFieldErrors({ ...debt, version, contactEmail: 'a b@c.vn' }).contactEmail).toBeDefined();
      expect(debtFieldErrors({ ...debt, version, contactEmail: `${'a'.repeat(250)}@b.vn` })).toEqual({
        contactEmail: { key: 'Tối đa {0} ký tự.', values: [254] },
      });
      expect(debtFieldErrors({ ...debt, version, contactName: 'n'.repeat(161), contactPhone: '9'.repeat(41) })).toEqual(
        {
          contactName: { key: 'Tối đa {0} ký tự.', values: [160] },
          contactPhone: { key: 'Tối đa {0} ký tự.', values: [40] },
        },
      );
    }
  });

  it('never lets a schema refuse the debt without a field error', () => {
    for (const change of [
      { partyName: '' },
      { partyName: 'x'.repeat(161) },
      { total: null, totalText: 'x' },
      { total: 0, totalText: '0' },
      { note: 'x'.repeat(501) },
      { contactEmail: 'nope' },
      { contactName: 'x'.repeat(161) },
      { contactPhone: 'x'.repeat(41) },
    ]) {
      const draft = { ...debt, ...change };
      expect(
        createDebtInputSchema.safeParse({
          kind: draft.kind,
          partyName: draft.partyName,
          total: draft.total,
          note: draft.note,
          ...createContactInput(draft),
        }).success,
      ).toBe(false);
      expect(
        updateDebtInputSchema.safeParse({
          version: 1,
          partyName: draft.partyName,
          total: draft.total,
          note: draft.note,
          ...updateContactInput(draft),
        }).success,
      ).toBe(false);
      expect(Object.keys(debtFieldErrors(draft)).length).toBeGreaterThan(0);
      expect(Object.keys(debtFieldErrors({ ...draft, version: 1 })).length).toBeGreaterThan(0);
    }
  });
});
