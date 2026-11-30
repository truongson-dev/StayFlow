import { translateUi } from './ui-language';

const statusLabels: Record<string, string> = {
  READY: 'Sẵn sàng',
  OCCUPIED: 'Đang có khách',
  DIRTY: 'Cần dọn',
  MAINTENANCE: 'Bảo trì',
};
const typeNames: Record<string, string> = {
  'single room': 'Phòng đơn',
  'double room': 'Phòng đôi',
  'twin room': 'Phòng hai giường đơn',
  'family suite': 'Phòng suite gia đình',
  'standard room': 'Phòng tiêu chuẩn',
  'deluxe room': 'Phòng cao cấp',
  suite: 'Phòng suite',
};
/** Only recognized generic names are localized; hotel-authored names remain intact. */
export function roomTypeLabel(name: string): string {
  return translateUi(typeNames[name.trim().toLowerCase()] ?? name);
}
export function roomStatusLabel(
  code: string,
  name: string,
  translate: (label: string) => string = translateUi,
): string {
  return statusLabels[code] ? translate(statusLabels[code]) : name;
}

const accommodationTypeNames: Record<string, string> = {
  hotel: 'Khách sạn',
  resort: 'Khu nghỉ dưỡng',
  appartment: 'Căn hộ',
};
export function accommodationTypeLabel(type: string): string {
  const label = accommodationTypeNames[type.trim().toLowerCase()];
  return label ? translateUi(label) : type;
}
