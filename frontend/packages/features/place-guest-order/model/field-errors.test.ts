import { expect, it, vi } from 'vitest';
import { guestOrderIntentError, placeGuestOrderFieldErrors } from './field-errors';

const items = [{ itemId: 'water', qty: 1 }];

it('asks for the payment the order intent misses', () => {
  const error = guestOrderIntentError({ note: '', items });
  expect(placeGuestOrderFieldErrors({ error, cartChanged: false, priceReviewRequired: false })).toEqual({
    settlement: { key: 'Chọn cách thanh toán để đặt hàng.' },
  });
  expect(
    placeGuestOrderFieldErrors({
      error: guestOrderIntentError({ settlement: 'CASH', note: '', items }),
      cartChanged: false,
      priceReviewRequired: false,
    }),
  ).toEqual({});
});

it('points a changed cart and each schema refusal at its field', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const error = guestOrderIntentError({
    note: 'x'.repeat(501),
    items: Array.from({ length: 101 }, (_, index) => ({ itemId: `i${index}`, qty: 1 })),
  });
  expect(placeGuestOrderFieldErrors({ error, cartChanged: true, priceReviewRequired: false })).toEqual({
    cart: { key: 'Xem và điều chỉnh các món đã thay đổi để đặt hàng.' },
    settlement: { key: 'Chọn cách thanh toán để đặt hàng.' },
    note: { key: 'Tối đa {0} ký tự.', values: [500] },
  });
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

it('reviews a changed price before asking for the payment again', () => {
  const error = guestOrderIntentError({ note: '', items });
  expect(placeGuestOrderFieldErrors({ error, cartChanged: false, priceReviewRequired: true })).toEqual({});
});
