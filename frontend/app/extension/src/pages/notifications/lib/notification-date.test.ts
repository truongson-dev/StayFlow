import { describe, expect, it } from 'vitest';
import { notificationDate } from './notification-date';

const zone = 'Asia/Ho_Chi_Minh';
/** An instant at hotel wall-clock [wall] (`yyyy-MM-ddTHH:mm`), Hồ Chí Minh City being UTC+7. */
const hotel = (wall: string) => `${wall}:00+07:00`;
const date = (createdAt: string, now: string, locale = 'en-GB') =>
  notificationDate(hotel(createdAt), new Date(hotel(now)), locale, zone);

describe('notification calendar labels', () => {
  it('groups across month/year boundaries using hotel calendar days', () => {
    const now = '2026-01-01T00:05';
    expect(date('2025-12-31T23:58', now, 'vi-VN').group).toBe('Hôm qua');
    expect(date('2026-01-01T00:01', now).group).toBe('Hôm nay');
    expect(date('2025-12-30T12:00', now).group).toBe('30/12/2025');
  });
  it('follows the hotel day, not the device day', () => {
    // 23:30 UTC on 10/09 is already 06:30 on 11/09 at the hotel.
    const row = notificationDate('2026-09-10T23:30:00Z', new Date(hotel('2026-09-11T12:00')), 'en-GB', zone);
    expect(row.group).toBe('Hôm nay');
    expect(row.key).toBe('2026-09-11');
  });
  it('formats relative time without showing future minutes for minor clock skew', () => {
    const now = '2026-09-11T12:00';
    expect(date('2026-09-11T11:55', now).time).toBe('5 minutes ago');
    expect(date('2026-09-11T12:01', now).time).toBe('this minute');
  });
  it('uses explicit dates for older days, keeps different years separate and reads them on the hotel clock', () => {
    const now = '2026-09-11T12:00';
    expect(date('2026-09-09T12:00', now).group).toBe('09/09/2026');
    expect(date('2026-09-08T12:00', now).group).toBe('08/09/2026');
    expect(date('2025-09-11T12:00', now).group).toBe('11/09/2025');
    expect(date('2026-09-09T20:04', now, 'vi-VN').time).toBe('20:04 09/09/2026');
  });
  it('moves today to yesterday at midnight, including leap day', () => {
    expect(date('2024-02-29T23:58', '2024-02-29T23:59').group).toBe('Hôm nay');
    expect(date('2024-02-29T23:58', '2024-03-01T00:01').group).toBe('Hôm qua');
    expect(date('2024-02-29T23:58', '2024-03-02T00:01').group).toBe('29/02/2024');
  });
});
