import { expect, it } from 'vitest';
import { PMS_PRODUCTS, pmsProductAt } from './products';

it('opens only the PMS whose login address is known', () => {
  expect(PMS_PRODUCTS.filter((product) => product.loginUrl).map((product) => product.id)).toEqual(['KIOTVIET']);
  for (const product of PMS_PRODUCTS) if (product.loginUrl) expect(new URL(product.loginUrl).protocol).toBe('https:');
});

it('names the product of a PMS origin', () => {
  expect(pmsProductAt('https://hotel.kiotviet.vn')?.id).toBe('KIOTVIET');
  expect(pmsProductAt('https://pms.example.vn')).toBeUndefined();
});
