import { expect, it } from 'vitest';
import { createI18n, translate, type Locale } from '@repo/shared/i18n';
import { notificationDate } from './notification-date';

const i18n = createI18n({
  mobile: {
    en: {
      'Hôm nay': 'Today',
      'Hôm qua': 'Yesterday',
    },
    ko: {
      'Hôm nay': '오늘',
      'Hôm qua': '어제',
    },
  },
});
const zone = 'Asia/Ho_Chi_Minh';
// 05:00Z is noon at the hotel on 01/01/2026.
const now = new Date('2026-01-01T05:00:00Z');
const format = (locale: Locale, createdAt: string, timeZone = zone) =>
  notificationDate(createdAt, now, locale, timeZone, (key, ...values) =>
    translate(i18n, 'mobile', key, values, locale),
  );

it('writes every row, today included, as HH:mm dd/MM/yyyy on the hotel clock (R7-android-24)', () => {
  expect(format('vi', '2026-01-01T04:55:00Z')).toEqual({
    key: '2026-01-01',
    group: 'Hôm nay',
    time: '11:55 01/01/2026',
  });
  expect(format('vi', '2026-01-01T05:01:00Z').time).toBe('12:01 01/01/2026');
  expect(format('vi', '2025-12-31T16:00:00Z')).toMatchObject({ group: 'Hôm qua', time: '23:00 31/12/2025' });
});

it('groups by the hotel calendar day and writes older rows as dd/MM/yyyy and HH:mm dd/MM/yyyy', () => {
  // 17:30Z on 31/12 is already 00:30 on 01/01 at the hotel, so it is today there whatever the device zone.
  expect(format('vi', '2025-12-31T17:30:00Z')).toMatchObject({ key: '2026-01-01', group: 'Hôm nay' });
  expect(format('vi', '2025-12-20T02:05:00Z')).toEqual({
    key: '2025-12-20',
    group: '20/12/2025',
    time: '09:05 20/12/2025',
  });
  // The same instant is still yesterday at a New York hotel.
  expect(format('en', '2026-01-01T03:00:00Z', 'America/New_York').group).toBe('Yesterday');
});

it('follows the in-app language for words and date formatting', () => {
  expect(format('en', '2026-01-01T04:55:00Z').group).toBe('Today');
  expect(format('ko', '2026-01-01T03:00:00Z').group).toBe('오늘');
  expect(format('en', '2025-12-31T16:00:00Z').group).toBe('Yesterday');
  expect(format('ko', '2025-12-31T16:00:00Z').group).toBe('어제');
  expect(format('en', '2025-12-20T02:05:00Z').group).toBe('20/12/2025');
  expect(format('ko', '2025-12-20T02:05:00Z').group).not.toBe(format('en', '2025-12-20T02:05:00Z').group);
});
