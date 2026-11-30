import { describe, expect, it } from 'vitest';
import type { PersonDraft } from '../model/person-draft';
import { declaredPersonFieldErrors } from './person-field-errors';

const draft: PersonDraft = {
  fullName: 'Nguyễn Văn An',
  dateOfBirth: '1990-01-01',
  gender: 'male',
  nationality: 'VN',
  documentType: 'cccd',
  documentNumber: '012345678901',
  phone: '',
  email: '',
  address: '12 Lê Lợi, Huế',
  relation: '',
};

describe('declared person field errors', () => {
  it('accepts a complete declaration', () => {
    expect(declaredPersonFieldErrors(draft, 'REPRESENTATIVE', '2026-10-29')).toEqual({});
  });
  it('names each refused field with its own copy', () => {
    expect(
      declaredPersonFieldErrors(
        { ...draft, fullName: '', documentNumber: '123', address: 'Huế', email: 'x' },
        'MEMBER',
        '2026-10-29',
      ),
    ).toEqual({
      fullName: { key: 'Vui lòng nhập họ và tên.' },
      documentNumber: { key: 'CCCD/CMND cần 9 hoặc 12 chữ số.' },
      email: { key: 'Email chưa đúng định dạng.' },
      address: { key: 'Địa chỉ cần có ít nhất 5 ký tự.' },
    });
  });
});
