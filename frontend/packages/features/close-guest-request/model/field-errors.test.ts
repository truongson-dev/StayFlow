import { expect, it } from 'vitest';
import { MAX_HANDOVER_REASON } from '@repo/entities/task';
import { closeGuestRequestFieldErrors } from './field-errors';
import { closeGuestRequestInputSchema } from './input';

it('asks for a reason before a guest request is closed', () => {
  expect(closeGuestRequestFieldErrors({ reason: '  ' })).toEqual({
    reason: { key: 'Nhập lý do hủy yêu cầu của khách.' },
  });
  expect(closeGuestRequestFieldErrors({ reason: 'Hết hàng' })).toEqual({});
});

it('caps the reason at the schema limit', () => {
  expect(closeGuestRequestFieldErrors({ reason: 'x'.repeat(MAX_HANDOVER_REASON + 1) })).toEqual({
    reason: { key: 'Tối đa {0} ký tự.', values: [MAX_HANDOVER_REASON] },
  });
});

it('never lets the schema refuse the reason without a field error', () => {
  for (const reason of ['', ' ', 'x'.repeat(MAX_HANDOVER_REASON + 1)]) {
    expect(closeGuestRequestInputSchema.safeParse({ reason }).success).toBe(false);
    expect(Object.keys(closeGuestRequestFieldErrors({ reason }))).toEqual(['reason']);
  }
});
