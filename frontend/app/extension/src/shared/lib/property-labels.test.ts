import { afterEach, expect, it, vi } from 'vitest';
import { roomStatusLabel, roomTypeLabel, accommodationTypeLabel } from './property-labels';

it.each([
  ['READY', 'Sẵn sàng', 'Ready'],
  ['OCCUPIED', 'Đang có khách', 'Occupied'],
  ['DIRTY', 'Cần dọn', 'Needs cleaning'],
  ['MAINTENANCE', 'Bảo trì', 'Maintenance'],
])('localizes %s from its code independently of the saved catalog name', (code, vietnamese, english) => {
  expect(roomStatusLabel(code!, 'Backend catalog name', (label) => label)).toBe(vietnamese);
  expect(roomStatusLabel(code!, 'Tên đã lưu', () => english!)).toBe(english);
});
it('preserves unknown catalog names without inventing a status', () => {
  expect(roomStatusLabel('FUTURE_CODE', 'Custom name', () => 'wrong')).toBe('Custom name');
});

afterEach(() => vi.unstubAllGlobals());
it('localizes generic type names and preserves custom hotel names', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'vi' });
  expect(roomTypeLabel('Double room')).toBe('Phòng đôi');
  expect(roomTypeLabel('Family suite')).toBe('Phòng suite gia đình');
  expect(roomTypeLabel('Ocean View - Lotus')).toBe('Ocean View - Lotus');
  vi.stubGlobal('localStorage', { getItem: () => 'en' });
  expect(roomTypeLabel('Double room')).toBe('Double room');
  expect(roomTypeLabel('Phòng đôi')).toBe('Double room');
});

it('localizes accommodation codes while preserving custom types', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'vi' });
  expect(['hotel', 'resort', 'appartment'].map(accommodationTypeLabel)).toEqual([
    'Khách sạn',
    'Khu nghỉ dưỡng',
    'Căn hộ',
  ]);
  expect(accommodationTypeLabel('Boutique Lotus')).toBe('Boutique Lotus');
  vi.stubGlobal('localStorage', { getItem: () => 'en' });
  expect(['hotel', 'resort', 'appartment'].map(accommodationTypeLabel)).toEqual(['Hotel', 'Resort', 'Apartment']);
});
