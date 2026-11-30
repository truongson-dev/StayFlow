import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { noDebtContact } from '@repo/entities/debt';
import { receivableFieldErrors, receivableServerField } from './field-errors';
import { noReceivableParty, receivablePartyInput, type ReceivablePartyDraft } from './party';

const known = { name: 'Công ty A', contactName: null, contactPhone: null, contactEmail: null, remaining: null };
const picked: ReceivablePartyDraft = { mode: 'picked', party: known };
const created = (name: string, contact = {}): ReceivablePartyDraft => ({
  mode: 'create',
  name,
  contact: { ...noDebtContact, ...contact },
});

it('needs a positive amount and the party that owes it', () => {
  expect(receivableFieldErrors({ amount: 1000, party: picked })).toEqual({});
  expect(receivableFieldErrors({ amount: 1000, party: created('Công ty A') })).toEqual({});
  expect(receivableFieldErrors({ amount: 0, party: created(' ') })).toEqual({
    amount: { key: 'Nhập số tiền nguyên lớn hơn 0 (VND).' },
    partyName: { key: 'Nhập tên bên trả.' },
  });
});

it('takes search text for nobody: the desk picks a party or creates one', () => {
  for (const party of [noReceivableParty, { mode: 'search', text: 'Công ty A' } as const])
    expect(receivableFieldErrors({ amount: 1, party })).toEqual({
      partyName: { key: 'Chọn bên trả hoặc tạo bên mới.' },
    });
});

it('names the length limits the request schema refuses, and leaves a blank note out', () => {
  expect(receivableFieldErrors({ amount: 1, party: picked, note: '  ' })).toEqual({});
  expect(receivableFieldErrors({ amount: 1, party: created('a'.repeat(161)), note: 'n'.repeat(501) })).toEqual({
    partyName: { key: 'Tối đa {0} ký tự.', values: [160] },
    note: { key: 'Tối đa {0} ký tự.', values: [500] },
  });
});

it('checks a new party with the words of the debt form, and only what was typed', () => {
  const party = created('A', { contactName: 'n'.repeat(161), contactPhone: '9'.repeat(41), contactEmail: 'x' });
  expect(receivableFieldErrors({ amount: 1, party })).toEqual({
    contactName: { key: 'Tối đa {0} ký tự.', values: [160] },
    contactPhone: { key: 'Tối đa {0} ký tự.', values: [40] },
    contactEmail: { key: 'Nhập email hợp lệ, ví dụ ten@congty.vn.' },
  });
  expect(receivableFieldErrors({ amount: 1, party: created('A', { contactPhone: '   ' }) })).toEqual({});
});

it('places every schema refusal of the form input on a field', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const input of [
    { amount: null, party: picked },
    { amount: 2.5, party: picked },
    { amount: 1, party: created('') },
    { amount: 1, party: picked, note: 'n'.repeat(501) },
  ])
    expect(Object.keys(receivableFieldErrors(input)).length).toBeGreaterThan(0);
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

describe('the debtor a transfer sends', () => {
  it('is a picked party with the contact it has', () => {
    expect(
      receivablePartyInput({ mode: 'picked', party: { ...known, contactName: 'Chị Lan', contactPhone: '0905123456' } }),
    ).toEqual({ partyName: 'Công ty A', contactName: 'Chị Lan', contactPhone: '0905123456' });
    expect(receivablePartyInput(picked)).toEqual({ partyName: 'Công ty A' });
  });

  it('is a new party with only the contact typed, never a blank part', () => {
    expect(receivablePartyInput(created('B', { contactPhone: '  ', contactEmail: 'a@b.vn' }))).toEqual({
      partyName: 'B',
      contactEmail: 'a@b.vn',
    });
    expect(receivablePartyInput(created('B'))).toEqual({ partyName: 'B' });
  });
});

describe('a refusal the server names a field for', () => {
  const refused = (field: string) =>
    new ApiRequestError({ kind: 'http', status: 400, message: 'x', code: 'VALIDATION', params: { field } });

  it('lands on that field when the popup shows it', () => {
    expect(receivableServerField(refused('partyName'), picked)).toBe('partyName');
    expect(receivableServerField(refused('contactEmail'), created('A'))).toBe('contactEmail');
  });

  it('stays a toast when the popup has no such field', () => {
    expect(receivableServerField(refused('contactEmail'), picked)).toBeUndefined();
    expect(receivableServerField(refused('method'), created('A'))).toBeUndefined();
    expect(receivableServerField(null, created('A'))).toBeUndefined();
  });
});
