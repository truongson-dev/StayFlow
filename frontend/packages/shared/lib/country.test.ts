import { expect, it } from 'vitest';
import { COUNTRY_CODES, countryName, countryOptions } from './country';

it('names a nationality code in the reader language', () => {
  expect(countryName('DE', 'vi-VN')).toBe('Đức');
  expect(countryName('de', 'en-GB')).toBe('Germany');
  expect(countryName('VN', 'ko-KR')).toBe('베트남');
});

it('keeps an unknown or malformed code as sent and nothing for no code', () => {
  expect(countryName('XYZ', 'vi-VN')).toBe('XYZ');
  expect(countryName('', 'vi-VN')).toBeNull();
  expect(countryName(null, 'vi-VN')).toBeNull();
});

it('offers every ISO country once, common nationalities first, in the reader language', () => {
  expect(COUNTRY_CODES).toHaveLength(243);
  const options = countryOptions('vi-VN');
  expect(options).toHaveLength(243);
  expect(new Set(options.map((option) => option.value)).size).toBe(243);
  expect(options.slice(0, 3)).toEqual([
    { value: 'VN', label: 'Việt Nam' },
    { value: 'KR', label: 'Hàn Quốc' },
    { value: 'CN', label: 'Trung Quốc' },
  ]);
  expect(countryOptions('en-GB').find((option) => option.value === 'DE')?.label).toBe('Germany');
  const others = countryOptions('en-GB')
    .slice(15)
    .map((option) => option.label);
  expect(others).toEqual([...others].sort(new Intl.Collator('en-GB').compare));
});

it('keeps a stored code outside the list selectable', () => {
  expect(countryOptions('en-GB', 'XK')[0]?.value).toBe('XK');
  expect(countryOptions('en-GB', 'VN')).toHaveLength(243);
  expect(countryOptions('vi-VN', 'AQ')[0]).toEqual({ value: 'AQ', label: 'Nam Cực' });
});

it('leaves out territories where nobody is a national (R7-19)', () => {
  for (const code of ['AQ', 'BV', 'HM', 'TF', 'UM', 'GS']) expect(COUNTRY_CODES).not.toContain(code);
  expect(countryOptions('vi-VN').some((option) => option.label === 'Nam Cực')).toBe(false);
  expect(countryName('AQ', 'vi-VN')).toBe('Nam Cực');
});
