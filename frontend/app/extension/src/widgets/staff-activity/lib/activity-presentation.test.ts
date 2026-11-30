import { expect, it } from 'vitest';
import { activityIcon } from './activity-presentation';

it('distinguishes reservation operations and tolerates older records without details', () => {
  const action = 'reservation.reservation.update';
  for (const [operation, icon] of [
    ['create', 'arrival'],
    ['close', 'departure'],
    ['unknown', 'calendar'],
  ] as const)
    expect(activityIcon({ action, details: { operation } })).toBe(icon);
  expect(activityIcon({ action })).toBe('calendar');
});
it('covers all emitted catalog actions with a nonempty icon', () => {
  for (const kind of ['floor', 'room_type', 'room_status', 'room']) {
    for (const operation of ['create', 'update', 'delete'])
      expect(activityIcon({ action: `property.${kind}.${operation}` })).not.toBe('history');
  }
});
it('covers communication, QR, edited task and work shifts', () => {
  for (const action of [
    'reservation.qr.generate',
    'communication.channel.create',
    'communication.channel.update',
    'communication.channel.archive',
    'communication.voice.open',
    'communication.voice.close',
    'task.task.edited',
    'WORK_SHIFT_STARTED',
    'WORK_SHIFT_STOPPED',
    'WORK_SHIFT_EXPIRED',
    'WORK_SHIFT_EXTENDED',
    'task.task.reassign',
  ])
    expect(activityIcon({ action })).not.toBe('history');
});
it('keeps a visible fallback icon for unknown events', () => {
  expect(activityIcon({ action: 'future.action.changed' })).toBe('history');
});
