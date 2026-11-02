import type { BookingRoom } from '@repo/entities/booking';
import type { FolioChargeGroup } from '@repo/entities/folio';
import type { Translate } from '@repo/shared/i18n';
import { erasedPersonLabel } from '@repo/shared/lib';
// Relative on purpose: this lib runs under the root Vitest config, which has no `@/` alias.

/** Vietnamese catalog keys of the folio groups the drawer explains its subtotal with (R7-13). */
export const folioGroupLabels: Readonly<Record<FolioChargeGroup, string>> = {
  ROOM: 'Tiền phòng',
  DISCOUNT: 'Giảm giá',
  SURCHARGE: 'Phụ thu',
  SERVICE: 'Dịch vụ',
  CANCELLATION_FEE: 'Phí hủy',
  ADJUSTMENT: 'Điều chỉnh',
};

/**
 * R7-13: who stays in a room, the primary guest first: "Nguyễn An +1". Guests are declared at check-in (R5-19), so a
 * pending room says it is not checked in yet. A deleted name reads as erased; a guest whose name the viewer may not
 * read (a companion without `guest.identity.read`) gives way to the next named one, and a room with no readable name
 * shows its head count.
 */
export function roomGuests(room: Pick<BookingRoom, 'status' | 'occupants'>, t: Translate) {
  if (room.occupants.length === 0) return room.status === 'PENDING' ? t('Chưa nhận phòng') : '—';
  // A deleted person is said so whoever looks; a name the viewer may not read gives way to the next one.
  const shown = [...room.occupants]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    .find((occupant) => occupant.erased || occupant.fullName !== null);
  if (!shown) return t('{0} khách', room.occupants.length);
  const name = shown.erased ? t(erasedPersonLabel.key) : shown.fullName!;
  // A no-break space keeps the count with the name when the column wraps.
  return room.occupants.length > 1 ? t('{0}\u00a0+{1}', name, room.occupants.length - 1) : name;
}
