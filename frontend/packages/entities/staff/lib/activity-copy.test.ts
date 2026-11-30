import { describe, expect, it } from 'vitest';
import { staffActivityLabel } from './activity-copy';

const unknown = { key: 'Hoạt động khác' };

describe('staff activity copy', () => {
  it('labels every action the backend and the merged task history emit', () => {
    const actions = [
      'WORK_SHIFT_STARTED',
      'WORK_SHIFT_STOPPED',
      'WORK_SHIFT_EXPIRED',
      'WORK_SHIFT_EXTENDED',
      'property.accommodation.update',
      ...['floor', 'room_type', 'room_status', 'room'].flatMap((kind) =>
        ['create', 'update', 'delete', 'activate'].map((operation) => `property.${kind}.${operation}`),
      ),
      'reservation.qr.generate',
      'communication.channel.create',
      'communication.channel.update',
      'communication.channel.archive',
      'communication.voice.open',
      'communication.voice.close',
      ...['created', 'edited', 'claim', 'assign', 'assigned', 'reassign', 'complete'].map((a) => `task.task.${a}`),
      ...['cancel', 'withdraw', 'escalated', 'reminded', 'release'].map((action) => `task.task.${action}`),
    ];
    const keys = actions.map((action) => staffActivityLabel({ action }).key);
    expect(keys).not.toContain(unknown.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(staffActivityLabel({ action: 'property.room.create' })).toEqual({ key: 'Tạo phòng' });
  });

  it('tells reservation operations apart and tolerates records without details', () => {
    const action = 'reservation.reservation.update';
    expect(staffActivityLabel({ action, details: { operation: 'create' } })).toEqual({ key: 'Tạo lưu trú' });
    expect(staffActivityLabel({ action, details: { operation: 'close' } })).toEqual({ key: 'Kết thúc lưu trú' });
    expect(staffActivityLabel({ action, details: { expiresAt: '2026-10-05T05:00:00Z' } })).toEqual({
      key: 'Cập nhật lưu trú',
    });
    expect(staffActivityLabel({ action })).toEqual({ key: 'Cập nhật lưu trú' });
  });

  it('never shows the raw code of an unknown record', () => {
    expect(staffActivityLabel({ action: 'future.action.changed' })).toEqual(unknown);
    expect(staffActivityLabel({ action: 'toString' })).toEqual(unknown);
  });
});
