import { expect, it, vi } from 'vitest';
import { accommodationTypeChoices, accommodationTypeLabel } from './accommodation-type';

// The real barrel loads React Native; these helpers only need the catalog marker.
vi.mock('../../../shared/lib', () => ({ markText: (key: string) => key }));

it('labels the stored accommodation type like the Console and keeps an unknown code selectable (R7-android-09)', () => {
  expect(accommodationTypeLabel('hotel')).toBe('Khách sạn');
  expect(accommodationTypeLabel('resort')).toBe('Khu nghỉ dưỡng');
  expect(accommodationTypeLabel('appartment')).toBe('Căn hộ');
  expect(accommodationTypeLabel('glamping')).toBe('glamping');
  expect(accommodationTypeChoices('hotel').map((option) => option.value)).toEqual(['hotel', 'resort', 'villa']);
  expect(accommodationTypeChoices('appartment')[0]).toEqual({ value: 'appartment', label: 'Căn hộ' });
  expect(accommodationTypeChoices('appartment').map((option) => option.value)).toEqual([
    'appartment',
    'hotel',
    'resort',
    'villa',
  ]);
});
