import type { GroupPaymentScene } from '@di/ui/checkin-journey.web';
import type {
  CheckinGroupStatus,
  Gender,
  GroupPaymentMode,
  OtaSource,
  RoomPreference,
} from '@repo/entities/checkin-group';
import { type DocumentType } from '@repo/entities/checkin-group';

// These return Vietnamese source copy; callers translate it at render so a language switch applies.

export { stayPurposeLabels as purposeLabels } from '@repo/entities/checkin-group';

export const roomPreferenceLabels: Record<RoomPreference, string> = {
  standard: 'Phòng tiêu chuẩn',
  superior: 'Phòng superior',
  deluxe: 'Phòng deluxe',
  family: 'Phòng gia đình',
  suite: 'Phòng suite',
};

/** Brand names stay as written; only the two generic choices are translated. */
export const otaSourceLabels: Record<OtaSource, string> = {
  not_online: 'Đặt trực tiếp với khách sạn',
  booking_com: 'Booking.com',
  agoda: 'Agoda',
  traveloka: 'Traveloka',
  ivivu: 'iVIVU',
  vntrip: 'Vntrip',
  expedia: 'Expedia',
  airbnb: 'Airbnb',
  trip_com: 'Trip.com',
  mytour: 'Mytour',
  klook: 'Klook',
  gotadi: 'Gotadi',
  other: 'Kênh khác',
};

export const genderLabels: Record<Gender, string> = { female: 'Nữ', male: 'Nam', other: 'Khác' };

export const documentTypeLabels: Record<DocumentType, string> = {
  cccd: 'CCCD',
  cmnd: 'CMND',
  driving_license: 'Giấy phép lái xe',
  passport: 'Hộ chiếu',
  birth_certificate: 'Giấy khai sinh',
  health_insurance: 'Bảo hiểm y tế',
  personal_identifier_notice: 'Thông báo số định danh cá nhân',
};

export const groupPaymentScenes: Record<GroupPaymentMode, GroupPaymentScene> = {
  SHARED_ALL: 'shared-all',
  SEPARATE: 'separate',
  SHARED_STAY: 'shared-stay',
};

export const groupStatusLabels: Record<CheckinGroupStatus, string> = {
  SUBMITTED: 'Đã gửi khách sạn',
  USED: 'Đã nhận phòng',
  EXPIRED: 'Đã hết hạn',
};
