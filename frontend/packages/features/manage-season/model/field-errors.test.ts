import { describe, expect, it } from 'vitest';
import { seasonFieldErrors } from './field-errors';

const season = {
  name: 'Cao điểm hè',
  roomTypeId: null,
  fromDate: '2026-06-01',
  toDate: '2026-08-31',
  deltaPct: 20,
  isActive: true,
};

describe('seasonFieldErrors', () => {
  it('accepts a complete season', () => {
    expect(seasonFieldErrors(season)).toEqual({});
  });

  it('asks for a 2–120 character name and a date range', () => {
    expect(seasonFieldErrors({ ...season, name: ' A ', fromDate: '', toDate: '' })).toEqual({
      name: { key: 'Tên cần từ 2 đến 120 ký tự.' },
      dates: { key: 'Chọn ngày bắt đầu và ngày kết thúc của giá mùa.' },
    });
  });

  it('refuses an end before the start', () => {
    expect(seasonFieldErrors({ ...season, fromDate: '2026-08-31', toDate: '2026-06-01' })).toEqual({
      dates: { key: 'Ngày kết thúc không được trước ngày bắt đầu.' },
    });
  });
});
