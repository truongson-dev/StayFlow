import { describe, expect, it, vi } from 'vitest';
import { roomTypeDraft, type RoomTypeDraft } from './draft';
import { roomTypeFieldErrors } from './field-errors';

const draft = roomTypeDraft({
  code: 'DLX',
  name: 'Deluxe',
  standardAdult: 2,
  standardChildren: 1,
  maxAdult: 3,
  maxChildren: 1,
});
const maximum = 'Sức chứa tối đa không được nhỏ hơn sức chứa tiêu chuẩn. Tăng lên ít nhất {0}.';
const wholeCount = { key: 'Nhập số khách là số nguyên từ 0 trở lên, ví dụ 2.' };

describe('roomTypeFieldErrors', () => {
  it('accepts a complete room type', () => {
    expect(roomTypeFieldErrors(draft, ['STD'])).toEqual({});
  });

  it('asks for a code and a name and refuses a taken code', () => {
    expect(roomTypeFieldErrors({ ...draft, code: '', name: ' ' }, [])).toEqual({
      code: { key: 'Nhập mã hạng phòng, ví dụ DLX.' },
      name: { key: 'Nhập tên hạng phòng, ví dụ Deluxe hướng biển.' },
    });
    expect(roomTypeFieldErrors({ ...draft, code: ' STD ' }, ['STD']).code?.key).toContain('Mã này đã được dùng');
  });

  it('keeps each maximum at or above its standard capacity', () => {
    expect(roomTypeFieldErrors({ ...draft, maxAdult: '1', maxChildren: '0' }, [])).toEqual({
      maxAdult: { key: maximum, values: [2] },
      maxChildren: { key: maximum, values: [1] },
    });
  });

  it('asks for every capacity as a whole count on its own field', () => {
    for (const typed of ['', ' ', 'abc', '1.5', '-1', '2 người', '1234567890']) {
      expect(
        roomTypeFieldErrors(
          { ...draft, standardAdult: typed, standardChildren: typed, maxAdult: typed, maxChildren: typed },
          [],
        ),
      ).toEqual({
        standardAdult: wholeCount,
        standardChildren: wholeCount,
        maxAdult: wholeCount,
        maxChildren: wholeCount,
      });
    }
  });

  it('places every schema refusal of the editor on a field', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const drafts: RoomTypeDraft[] = [
      { ...draft, code: ' ' },
      { ...draft, name: '' },
      { ...draft, standardAdult: '' },
      { ...draft, maxAdult: '1' },
      { ...draft, maxChildren: '0' },
      { ...draft, maxAdult: '1.5' },
    ];
    for (const typed of drafts) expect(Object.keys(roomTypeFieldErrors(typed, [])).length).toBeGreaterThan(0);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
