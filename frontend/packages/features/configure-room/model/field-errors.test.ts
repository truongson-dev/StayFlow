import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { normalizeRoomInput, roomFieldErrors, roomServerField } from './field-errors';

const room = { code: '101', name: '', floorId: 'f1', roomTypeId: 't1', roomStatusId: 's1' };

describe('room field errors', () => {
  it('treats an empty or blank name as no name instead of silently blocking the save', () => {
    expect(roomFieldErrors(room)).toEqual({});
    expect(roomFieldErrors({ ...room, name: '   ' })).toEqual({});
    expect(normalizeRoomInput({ ...room, name: '  ' }).name).toBeNull();
    expect(normalizeRoomInput({ ...room, name: ' VIP ' }).name).toBe('VIP');
  });

  it('says how to fix each missing required value, in field order', () => {
    const errors = roomFieldErrors({ code: ' ', name: null, floorId: '', roomTypeId: '', roomStatusId: '' });
    expect(Object.keys(errors)).toEqual(['code', 'floorId', 'roomTypeId', 'roomStatusId']);
    expect(errors.code).toEqual({ key: 'Nhập số phòng, ví dụ 101.' });
    expect(errors.floorId).toEqual({ key: 'Chọn tầng của phòng.' });
  });

  it('maps a reported request field to the editor field', () => {
    const failure = (field: string) =>
      new ApiRequestError({ kind: 'http', status: 400, message: 'x', code: 'INVALID_INPUT', params: { field } });
    expect(roomServerField(failure('floorId'))).toBe('floorId');
    expect(roomServerField(failure('accommodationId'))).toBeUndefined();
    expect(roomServerField(new Error('x'))).toBeUndefined();
  });
});
