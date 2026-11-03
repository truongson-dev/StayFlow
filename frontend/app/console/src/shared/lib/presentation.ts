import type { DonutSlice } from '@di/ui';
import type { Translate } from '@repo/shared/i18n';

/** Tone of an in-use / discontinued flag; chosen from the value, never from its translated label. */
export function statusTone(active: boolean): 'success' | 'danger' {
  return active ? 'success' : 'danger';
}

/**
 * Presentation for the Property room status catalog codes (READY, OCCUPIED, DIRTY, MAINTENANCE).
 * Colors are theme tokens matching the status badge tones so charts and table pills agree; unknown codes fall
 * back to neutral.
 */
export type RoomStatusTone = 'info' | 'success' | 'warning' | 'neutral';
const roomStatusPresentation: Record<string, { tone: RoomStatusTone; color: DonutSlice['color']; label: string }> = {
  OCCUPIED: { tone: 'info', color: '$primary', label: 'Đang có khách' },
  READY: { tone: 'success', color: '$desktopSuccessText', label: 'Sẵn sàng' },
  DIRTY: { tone: 'warning', color: '$desktopWarningText', label: 'Cần dọn dẹp' },
  MAINTENANCE: { tone: 'neutral', color: '$desktopTextMuted', label: 'Bảo trì' },
};
export function roomStatusTone(code: string): RoomStatusTone {
  return roomStatusPresentation[code]?.tone ?? 'neutral';
}
export function roomStatusColor(code: string): DonutSlice['color'] {
  return roomStatusPresentation[code]?.color ?? '$desktopTextMuted';
}
/** Translated label for a known code; otherwise the catalog's own name, which is hotel data and stays as is. */
export function roomStatusLabel(code: string, name: string, translate: Translate): string {
  const label = roomStatusPresentation[code]?.label;
  return label ? translate(label) : name;
}

/** Up to two capital initials of a person's name (or e-mail) for an avatar: "Bùi Thanh Hà" → "BT". */
export function initialsOf(value: string): string {
  const parts = value.split(/[\s@._-]+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

/** Display names of the account types across the Console header, tables and support. */
export function accountTypeLabel(code: string, translate: Translate): string {
  const labels: Record<string, string> = {
    OWNER: 'Chủ khách sạn',
    STAFF: 'Nhân viên',
    AGENCY: 'Đối tác',
    ADMIN: 'Quản trị viên',
  };
  return Object.hasOwn(labels, code) ? translate(labels[code]!) : code;
}
