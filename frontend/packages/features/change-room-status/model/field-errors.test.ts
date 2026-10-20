import { describe, expect, it } from 'vitest';
import { changeRoomStatusSchema } from './change-room-status';
import { roomStatusChangeFieldErrors } from './field-errors';

const change = (statusId: string, reason: string) => ({
  id: 'room',
  statusId,
  expectedUpdatedAt: '2026-10-29T04:00:00Z',
  reason,
});
const catalog = { known: true, currentStatusId: 'ready' };

describe('roomStatusChangeFieldErrors', () => {
  it('asks for a new status and a reason', () => {
    expect(roomStatusChangeFieldErrors(change('', ' '), { known: false, currentStatusId: 'ready' })).toEqual({
      statusId: { key: 'Chọn trạng thái mới cho phòng.' },
      reason: { key: 'Nhập lý do thay đổi trạng thái phòng.' },
    });
  });

  it('refuses the current status and a reason over 500 characters', () => {
    expect(roomStatusChangeFieldErrors(change('ready', 'x'.repeat(501)), catalog)).toEqual({
      statusId: { key: 'Chọn trạng thái mới cho phòng.' },
      reason: { key: 'Lý do tối đa 500 ký tự.' },
    });
    expect(roomStatusChangeFieldErrors(change('gone', 'Khách làm đổ nước'), { ...catalog, known: false })).toEqual({
      statusId: { key: 'Chọn trạng thái mới cho phòng.' },
    });
  });

  it('accepts another known status with a reason', () => {
    expect(roomStatusChangeFieldErrors(change('dirty', 'Khách làm đổ nước'), catalog)).toEqual({});
  });

  it('never lets the schema refuse the form input without a field error', () => {
    for (const input of [change('', 'x'), change('dirty', ''), change('dirty', 'x'.repeat(501))]) {
      expect(changeRoomStatusSchema.safeParse(input).success).toBe(false);
      expect(Object.keys(roomStatusChangeFieldErrors(input, catalog)).length).toBeGreaterThan(0);
    }
  });
});
