import { afterEach, expect, it, vi } from 'vitest';
import { formatStayClock, formatStayDay, formatStayTime } from './booking-labels';

afterEach(() => vi.unstubAllGlobals());

it('reads a stay instant as hotel wall-clock time whatever the browser zone', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'en' });
  // 2026-09-25T18:30Z is already the next morning in Ho Chi Minh City and still the same afternoon in New York.
  expect(formatStayDay('2026-09-25T18:30:00Z', 'Asia/Ho_Chi_Minh')).toBe('26/09/2026');
  expect(formatStayClock('2026-09-25T18:30:00Z', 'Asia/Ho_Chi_Minh')).toBe('01:30');
  expect(formatStayDay('2026-09-25T18:30:00Z', 'America/New_York')).toBe('25/09/2026');
  expect(formatStayClock('2026-09-25T18:30:00Z', 'America/New_York')).toBe('14:30');
});

it('writes every desk date-time as HH:mm dd/MM/yyyy, 24-hour and without seconds', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'vi' });
  // R5-10: one format on every desk screen, lists included; no yearless variant.
  expect(formatStayTime('2026-10-04T13:04:59Z', 'Asia/Ho_Chi_Minh')).toBe('20:04 04/10/2026');
  vi.stubGlobal('localStorage', { getItem: () => 'en' });
  expect(formatStayTime('2026-10-04T13:04:59Z', 'Asia/Ho_Chi_Minh')).toBe('20:04 04/10/2026');
});
