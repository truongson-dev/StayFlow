import { describe, expect, it, vi } from 'vitest';
import { supplierFieldErrors } from './field-errors';

const supplier = { name: 'Nhà cung cấp A', phone: '', email: '', taxCode: '', address: '', note: '' };

describe('supplier field errors', () => {
  it('asks for a name when it is empty or blank', () => {
    expect(supplierFieldErrors({ ...supplier, name: '  ' })).toEqual({ name: { key: 'Nhập tên nhà cung cấp.' } });
    expect(supplierFieldErrors(supplier)).toEqual({});
  });

  it('names the length limit of each text the request schema refuses, in field order', () => {
    const errors = supplierFieldErrors({
      name: 'a'.repeat(161),
      phone: '1'.repeat(41),
      email: 'e'.repeat(255),
      taxCode: '2'.repeat(41),
      address: 'd'.repeat(301),
      note: 'n'.repeat(501),
    });
    expect(Object.keys(errors)).toEqual(['name', 'phone', 'email', 'taxCode', 'address', 'note']);
    expect(errors.name).toEqual({ key: 'Tối đa {0} ký tự.', values: [160] });
    expect(errors.email).toEqual({ key: 'Tối đa {0} ký tự.', values: [254] });
    expect(errors.note).toEqual({ key: 'Tối đa {0} ký tự.', values: [500] });
  });

  it('places every refusal of the editor input on a field', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const drafts = [
      { ...supplier, name: '' },
      { ...supplier, phone: '1'.repeat(41) },
      { ...supplier, address: 'd'.repeat(301) },
    ];
    for (const draft of drafts) expect(Object.keys(supplierFieldErrors(draft)).length).toBeGreaterThan(0);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
