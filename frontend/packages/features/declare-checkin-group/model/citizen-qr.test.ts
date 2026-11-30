import { describe, expect, it } from 'vitest';
import { parseCitizenQr } from './citizen-qr';

describe('DiOperator CCCD parser compatibility', () => {
  it('keeps the empty legacy-ID position and uppercase name', () => {
    expect(parseCitizenQr('079190000123||Nguyễn Văn An|25011990|Nam|12 Trần Phú|01012021')).toEqual({
      documentNumber: '079190000123',
      fullName: 'NGUYỄN VĂN AN',
      dateOfBirth: '1990-01-25',
      gender: 'male',
      nationality: 'VN',
      documentType: 'cccd',
      address: '12 Trần Phú',
    });
  });
  it('keeps legacy CMND separate from the current ID', () => {
    expect(parseCitizenQr('079190000123|123456789|Nguyễn Văn An|25011990|Nu|12 Trần Phú')).toMatchObject({
      documentNumber: '079190000123',
      fullName: 'NGUYỄN VĂN AN',
      gender: 'female',
      address: '12 Trần Phú',
    });
  });
  it.each(['||||', '|Nơi sinh sau ngày cấp|'])('ignores 2024 extensions %s', (extension) => {
    expect(
      parseCitizenQr(`079190000123||Nguyễn Văn An|25011990|Nam|12 Trần Phú|Đà Nẵng|01012024${extension}`),
    ).toMatchObject({ address: '12 Trần Phú, Đà Nẵng', dateOfBirth: '1990-01-25' });
  });
  it('preserves object aliases, normalization and optional fields', () => {
    expect(
      parseCitizenQr(
        JSON.stringify({
          id: '  123  ',
          full_name: ' Nguyễn  An ',
          birthDate: '25/01/1990',
          sex: 'f',
          place_of_residence: ' Đà  Nẵng ',
        }),
      ),
    ).toEqual({
      documentNumber: '123',
      fullName: 'NGUYỄN AN',
      dateOfBirth: '1990-01-25',
      gender: 'female',
      nationality: 'VN',
      documentType: 'cccd',
      address: 'Đà Nẵng',
    });
  });
  it('does not add document/name/calendar validation to the legacy recognizer', () => {
    expect(parseCitizenQr('ABC||A1|31021990')).toMatchObject({
      documentNumber: 'ABC',
      fullName: 'A1',
      dateOfBirth: '1990-02-31',
      gender: null,
      address: '',
    });
    expect(parseCitizenQr('ABC||Nguyễn An|')).toMatchObject({ dateOfBirth: null });
    expect(parseCitizenQr('ABC||Nguyễn An|25011990|Nam|' + 'x'.repeat(4100))).not.toBeNull();
  });
  it('preserves ISO birth dates instead of treating their digits as a day-first CCCD date', () => {
    expect(parseCitizenQr(JSON.stringify({ id: '123', name: 'Nguyễn An', dob: '1990-01-25' }))?.dateOfBirth).toBe(
      '1990-01-25',
    );
    expect(parseCitizenQr('123||Nguyễn An|25-01-1990|Nam|Đà Nẵng|01/01/2024')?.address).toBe('Đà Nẵng');
  });
  it.each(['', 'https://example.test', '{"code":"ABC123"}', '123||', '||Tên|01011990'])(
    'rejects the same missing identity shape: %s',
    (raw) => {
      expect(parseCitizenQr(raw)).toBeNull();
    },
  );
});
