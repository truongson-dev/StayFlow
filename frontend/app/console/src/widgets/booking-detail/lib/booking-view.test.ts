import { describe, expect, it } from 'vitest';
import type { BookingRoom } from '@repo/entities/booking';
import { folioChargeGroups } from '@repo/entities/folio';
import { folioGroupLabels, roomGuests } from './booking-view';

/** Fills `{0}`, `{1}`… like the catalog, keeping the Vietnamese key. */
const t = (key: string, ...values: unknown[]) => key.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)]));
const occupant = (id: string, fullName: string | null, isPrimary = false, erased = false) => ({
  id,
  guestId: fullName === null ? null : `guest-${id}`,
  fullName,
  erased,
  ageGroup: 'ADULT' as const,
  isPrimary,
});
const room = (status: BookingRoom['status'], occupants: BookingRoom['occupants'] = []) => ({ status, occupants });

describe('booking detail view', () => {
  it('labels every folio group', () => {
    expect(folioChargeGroups.map((group) => folioGroupLabels[group])).toEqual([
      'Tiền phòng',
      'Giảm giá',
      'Phụ thu',
      'Dịch vụ',
      'Phí hủy',
      'Điều chỉnh',
    ]);
  });

  it('names the primary guest first and counts the others', () => {
    const guests = [occupant('o-1', 'Trần Bình'), occupant('o-2', 'Nguyễn An', true), occupant('o-3', 'Lê Chi')];
    expect(roomGuests(room('IN_HOUSE', guests), t)).toBe('Nguyễn An\u00a0+2');
    expect(roomGuests(room('CHECKED_OUT', [occupant('o-1', 'Trần Bình', true)]), t)).toBe('Trần Bình');
  });

  it('says a deleted name is erased, whoever looks, and passes over names the viewer may not read', () => {
    expect(roomGuests(room('IN_HOUSE', [occupant('o-1', '', true, true), occupant('o-2', null)]), t)).toBe(
      'Đã xóa\u00a0+1',
    );
    expect(roomGuests(room('CHECKED_OUT', [occupant('o-1', null, true, true)]), t)).toBe('Đã xóa');
    expect(roomGuests(room('IN_HOUSE', [occupant('o-1', null, true), occupant('o-2', 'Lê Chi')]), t)).toBe(
      'Lê Chi\u00a0+1',
    );
    expect(roomGuests(room('IN_HOUSE', [occupant('o-1', null, true), occupant('o-2', null)]), t)).toBe('2 khách');
  });

  it('tells a room not checked in yet from one that ended without guests', () => {
    expect(roomGuests(room('PENDING'), t)).toBe('Chưa nhận phòng');
    expect(roomGuests(room('CANCELLED'), t)).toBe('—');
    expect(roomGuests(room('NO_SHOW'), t)).toBe('—');
    expect(roomGuests(room('IN_HOUSE'), t)).toBe('—');
  });
});
