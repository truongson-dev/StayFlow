import { expect, it } from 'vitest';
import { subscriptionRequestFieldErrors } from './request-field-errors';

const base = { requestId: 'request', expectedRevision: 'r1' };

it('asks for a rejection reason and a whole agreed amount, and accepts an empty forward note', () => {
  expect(subscriptionRequestFieldErrors({ kind: 'reject', ...base, reason: '   ' })).toEqual({
    reason: { key: 'Nhập lý do từ chối, tối đa 500 ký tự.' },
  });
  expect(subscriptionRequestFieldErrors({ kind: 'reject', ...base, reason: 'Sai cơ sở' })).toEqual({});
  expect(subscriptionRequestFieldErrors({ kind: 'activate', ...base, agreedAmount: Number.NaN })).toEqual({
    agreedAmount: { key: 'Nhập số tiền nguyên, không âm (VND).' },
  });
  expect(subscriptionRequestFieldErrors({ kind: 'activate', ...base, agreedAmount: 0 })).toEqual({});
  expect(subscriptionRequestFieldErrors({ kind: 'forward', ...base, note: '' })).toEqual({});
  expect(subscriptionRequestFieldErrors({ kind: 'forward', ...base, note: 'x'.repeat(501) })).toEqual({
    note: { key: 'Ghi chú tối đa 500 ký tự.' },
  });
  expect(subscriptionRequestFieldErrors({ kind: 'cancel', ...base })).toEqual({});
});
