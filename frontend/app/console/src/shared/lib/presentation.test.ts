import { expect, it } from 'vitest';
import { initialsOf, roomStatusLabel, statusTone } from './presentation';

const english: Record<string, string> = { 'Sẵn sàng': 'Ready' };
const translate = (key: string) => english[key] ?? key;

it('chooses the tone from the in-use flag rather than its translated label', () => {
  expect(statusTone(true)).toBe('success');
  expect(statusTone(false)).toBe('danger');
});

it('translates known room status codes and keeps hotel-defined names as they are', () => {
  expect(roomStatusLabel('READY', 'Phòng sẵn', translate)).toBe('Ready');
  expect(roomStatusLabel('VIP_HOLD', 'Giữ phòng VIP', translate)).toBe('Giữ phòng VIP');
});

it('takes avatar initials from the name or e-mail', () => {
  expect(initialsOf('Bùi Thanh Hà')).toBe('BT');
  expect(initialsOf('ha.bui@songhan.diid.vn')).toBe('HB');
  expect(initialsOf('')).toBe('?');
});
