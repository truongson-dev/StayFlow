import { expect, it } from 'vitest';
import { timeZoneOptions } from './time-zones';

it('offers the IANA zones with their UTC offset and keeps an unknown stored zone selectable', () => {
  const at = new Date('2026-10-04T00:00:00Z');
  const options = timeZoneOptions('Asia/Ho_Chi_Minh', at);
  expect(options).toContainEqual({ value: 'Asia/Ho_Chi_Minh', label: '(GMT+07:00) Asia / Ho Chi Minh' });
  expect(options).toContainEqual({ value: 'Asia/Seoul', label: '(GMT+09:00) Asia / Seoul' });
  expect(options.every((option) => /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(option.value))).toBe(true);
  expect(new Set(options.map((option) => option.value)).size).toBe(options.length);
  const legacy = timeZoneOptions('Asia/Saigon', at);
  expect(legacy.some((option) => option.value === 'Asia/Saigon')).toBe(true);
});
