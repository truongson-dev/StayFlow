import { uiCatalogs } from '@di/ui';
import { permissionLabel, permissionSummary } from '@repo/entities/access';
import { expect, it } from 'vitest';

// The access entity owns the permission copy; the shared UI catalog that `useUiText` reads translates it.
const translate = (catalog: Readonly<Record<string, string>>) => (label: string) => catalog[label] ?? `!${label}`;

const format = (text: string, values: unknown[]) =>
  text.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)]));

it('uses action verbs in English rather than status or role translations', () => {
  const english = translate(uiCatalogs.en);
  expect(permissionLabel('task.task.claim', english)).toBe('Task: Claim');
  expect(permissionLabel('task.task.complete', english)).toBe('Task: Complete');
  expect(permissionLabel('communication.channel.manage', english)).toBe('Chat channels: Manage');
  expect(permissionLabel('booking.stay.check_in', english)).toBe('Guest stays: Check in');
  expect(permissionLabel('finance.cash_entry.void', english)).toBe('Cash entries: Void');
});

it('labels permissions in Korean and keeps unknown grants visible', () => {
  expect(permissionLabel('property.room.read', translate(uiCatalogs.ko))).toBe('객실: 조회');
  expect(permissionLabel('future.resource.action', translate(uiCatalogs.ko))).toBe('future.resource.action');
});

it('tells the same grants as plain sentences in English and Korean through the shared catalog', () => {
  const codes = [
    'booking.booking.create',
    'booking.booking.update',
    'booking.booking.cancel',
    'finance.cash_shift.read',
  ];
  const tell = (catalog: Readonly<Record<string, string>>, locale: string) =>
    permissionSummary(codes, { translate: (key, ...values) => format(catalog[key] ?? `!${key}`, values), locale });
  expect(tell(uiCatalogs.en, 'en')).toEqual([
    { title: 'Bookings', sentences: ['Create, update, and cancel bookings.'] },
    { title: 'Cash and payments', sentences: ['View cashier shifts.'] },
  ]);
  expect(tell(uiCatalogs.ko, 'ko')).toEqual([
    { title: '예약', sentences: ['예약 생성, 수정 및 취소.'] },
    { title: '수입·지출', sentences: ['캐셔 근무 조회.'] },
  ]);
});
