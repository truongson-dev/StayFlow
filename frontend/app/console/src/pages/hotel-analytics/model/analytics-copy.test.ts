import { describe, expect, it } from 'vitest';
import type { AnalyticsNotice } from '@repo/entities/report';
import { noticeLine, shareLabel, type AnalyticsFormat } from './analytics-copy';

const format: AnalyticsFormat = {
  intl: 'vi',
  t: (key, ...values) => key.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)])),
  money: (amount) => `${amount} đ`,
  methods: { BANK_TRANSFER: 'Chuyển khoản' },
};
const previous = '22/10 – 31/10';
const notice = (code: string, tone: string, params: AnalyticsNotice['params'] = {}): AnalyticsNotice => ({
  code,
  tone,
  params,
});

describe('notice sentences', () => {
  it.each([
    [
      notice('GUEST_LONGER_STAY', 'INFO', { nationality: 'US', nights: 3.2, ratio: 2 }),
      'clock',
      'info',
      'Khách Hoa Kỳ ở trung bình 3,2 đêm, gấp 2 lần khách Việt Nam',
    ],
    [
      notice('GUEST_SMALL_PARTIES', 'INFO', { percent: 71 }),
      'guest',
      'info',
      '71% lượt lưu trú chỉ có một hoặc hai khách',
    ],
    [
      notice('GUEST_LARGE_PARTIES', 'INFO', { percent: 60 }),
      'guests',
      'info',
      '60% lượt lưu trú có từ ba khách trở lên',
    ],
    [
      notice('GUEST_FOREIGN_SHIFT', 'CAUTION', { percent: 40, previousPercent: 30, direction: 'UP' }),
      'globe',
      'caution',
      'Khách nước ngoài tăng từ 30% lên 40% so với 22/10 – 31/10',
    ],
    [
      notice('GUEST_FOREIGN_SHIFT', 'CAUTION', { percent: 20, previousPercent: 30, direction: 'DOWN' }),
      'globe',
      'caution',
      'Khách nước ngoài giảm từ 30% xuống 20% so với 22/10 – 31/10',
    ],
    [
      notice('GUEST_TOP_AGE', 'INFO', { band: 'A30_44', percent: 42 }),
      'guests',
      'info',
      'Nhóm tuổi 30–44 đông nhất, chiếm 42%',
    ],
    [
      notice('GUEST_TOP_AGE', 'INFO', { band: 'A60_PLUS', percent: 40 }),
      'guests',
      'info',
      'Nhóm tuổi từ 60 đông nhất, chiếm 40%',
    ],
    [
      notice('GUEST_TOP_SOURCE', 'INFO', { source: 'ZALO', percent: 19 }),
      'channel',
      'info',
      'Kênh đặt phòng nhiều nhất là Zalo, chiếm 19%',
    ],
    [
      notice('CASH_OUT_UP', 'ALERT', { percent: 12, cause: 'SUPPLIER' }),
      'up',
      'alert',
      'Tiền ra tăng 12%, chủ yếu do nhập hàng',
    ],
    [notice('CASH_OUT_UP', 'ALERT', { percent: 12 }), 'up', 'alert', 'Tiền ra tăng 12% so với 22/10 – 31/10'],
    [notice('CASH_OUT_DOWN', 'INFO', { percent: 15 }), 'down', 'info', 'Tiền ra giảm 15% so với 22/10 – 31/10'],
    [
      notice('CASH_RECEIVABLE_OPEN', 'CAUTION', { amount: 18400000 }),
      'wallet',
      'caution',
      'Còn 18400000 đ chưa thu về',
    ],
    [
      notice('CASH_PAYABLE_DUE_SOON', 'INFO', { amount: 6200000 }),
      'due',
      'info',
      'Đến hết 7 ngày tới phải trả 6200000 đ, kể cả khoản đã quá hạn',
    ],
    [
      notice('DEMAND_WEEKEND_BUSIER', 'INFO', { percent: 34 }),
      'calendar',
      'info',
      'Thứ Sáu và Thứ Bảy kín hơn ngày thường 34%',
    ],
    [
      notice('DEMAND_WEEKEND_QUIETER', 'INFO', { percent: 20 }),
      'calendar',
      'info',
      'Thứ Sáu và Thứ Bảy vắng hơn ngày thường 20%',
    ],
    [notice('DEMAND_LEAD_TIME', 'INFO', { days: 6 }), 'lead', 'info', 'Khách đặt trước trung bình 6 ngày'],
    [notice('DEMAND_LEAD_SAME_DAY', 'INFO'), 'lead', 'info', 'Khách thường đặt ngay trong ngày đến'],
    [notice('DEMAND_CANCELLED', 'CAUTION', { percent: 9 }), 'alert', 'caution', '9% đặt phòng bị hủy hoặc không đến'],
    [
      notice('DEMAND_TOP_ROOM_TYPE', 'INFO', { roomTypeId: 'r1', percent: 45, name: 'Deluxe đôi' }),
      'room',
      'info',
      'Hạng phòng Deluxe đôi được chọn nhiều nhất, chiếm 45%',
    ],
  ])('words %j', (input, icon, tone, text) => {
    expect(noticeLine(input, format, previous)).toEqual({ code: input.code, icon, tone, text });
  });

  it('leaves out a notice code this version does not know and reads an unknown tone as plain information', () => {
    expect(noticeLine(notice('SOMETHING_NEW', 'INFO'), format, previous)).toBeNull();
    expect(noticeLine(notice('DEMAND_LEAD_TIME', 'LOUD', { days: 2 }), format, previous)?.tone).toBe('info');
  });
});

describe('share labels', () => {
  it('names countries, booking sources, age bands, payment methods and the unnamed rest', () => {
    expect(shareLabel('nationality', { key: 'VN', label: null }, format)).toBe('Việt Nam');
    expect(shareLabel('nationality', { key: 'OTHER', label: null }, format)).toBe('Khác');
    expect(shareLabel('source', { key: 'BOOKING_COM', label: null }, format)).toBe('Booking.com');
    expect(shareLabel('source', { key: 'FUTURE', label: null }, format)).toBe('FUTURE');
    expect(shareLabel('age', { key: 'UNDER_18', label: null }, format)).toBe('Dưới 18');
    expect(shareLabel('method', { key: 'BANK_TRANSFER', label: null }, format)).toBe('Chuyển khoản');
    expect(shareLabel('leadTime', { key: 'DAYS_1_3', label: null }, format)).toBe('1–3 ngày');
    expect(shareLabel('roomType', { key: 'r1', label: 'Deluxe đôi' }, format)).toBe('Deluxe đôi');
    expect(shareLabel('roomType', { key: 'OTHER', label: null }, format)).toBe('Khác');
  });
});
