import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('@di/ui', () => Object.fromEntries(['Text', 'XStack', 'YStack'].map((name) => [name, name])));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: (string | number)[]) =>
      values.reduce<string>((text, value, index) => text.replace(`{${index}}`, String(value)), key),
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', () => ({ formatDayTime: (value: string) => `at ${value}` }));
import { CheckoutOverdue } from './checkout-overdue';

beforeEach(() => vi.stubGlobal('React', React));
afterEach(() => vi.unstubAllGlobals());

const overdue = {
  scheduledCheckOut: '2026-10-26T05:00:00Z',
  departureAt: '2026-10-28T08:00:00Z',
  lateMinutes: 180,
  lateAmount: 300000,
  nights: [
    { date: '2026-10-26', amount: 1000000 },
    { date: '2026-10-27', amount: 1000000 },
  ],
};
const render = (props: Partial<Parameters<typeof CheckoutOverdue>[0]> = {}) =>
  JSON.stringify(CheckoutOverdue({ overdue, waived: false, timeZone: 'Asia/Ho_Chi_Minh', ...props }));

it('lists each night at its own price, the late hours after them and the total', () => {
  const text = render();
  expect(text).toContain('Ở quá giờ trả phòng');
  expect(text).toContain('Dự kiến trả at 2026-10-26T05:00:00Z. Khách đi at 2026-10-28T08:00:00Z.');
  expect(text.match(/1 đêm/g)).toHaveLength(2);
  expect(text).toContain('Phụ thu trả muộn · 3 giờ');
  expect(text).toContain('Tổng ở quá giờ');
  expect(text).toContain('2.300.000');
});

it('leaves the surcharge out of the total once the desk waives it', () => {
  expect(render({ waived: true })).toContain('2.000.000');
  expect(render({ waived: true })).not.toContain('2.300.000');
});

it('names the room only when asked and shows no total while an amount is hidden', () => {
  expect(render({ roomCode: '201' })).toContain('Ở quá giờ trả phòng · phòng 201');
  const hidden = render({
    overdue: { ...overdue, lateAmount: null, nights: overdue.nights.map((night) => ({ ...night, amount: null })) },
  });
  expect(hidden).toContain('1 đêm');
  expect(hidden).not.toContain('Tổng ở quá giờ');
});

it('writes minutes alone and hours with minutes in plain words', () => {
  expect(render({ overdue: { ...overdue, lateMinutes: 45 } })).toContain('Phụ thu trả muộn · 45 phút');
  expect(render({ overdue: { ...overdue, lateMinutes: 150 } })).toContain('Phụ thu trả muộn · 2 giờ 30 phút');
  expect(render({ overdue: { ...overdue, lateMinutes: 0, lateAmount: 0 } })).not.toContain('Phụ thu trả muộn');
});
