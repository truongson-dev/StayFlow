import type { StayPurpose } from '../model/checkin-group.schema';

/** Vietnamese business copy; applications own translation and rendering. */
export const stayPurposeLabels: Record<StayPurpose, string> = {
  leisure: 'Du lịch',
  business: 'Công tác',
  study: 'Học tập',
  visiting: 'Thăm viếng',
  conference: 'Hội nghị',
  visiting_relatives: 'Thăm thân',
  charity: 'Từ thiện',
  international_organization: 'Tổ chức quốc tế',
  marriage: 'Kết hôn',
  consulate: 'Lãnh sự quán',
  aid: 'Viện trợ',
  embassy: 'Đại sứ quán',
  settlement: 'Định cư',
  marketing: 'Tiếp thị',
  journalism: 'Báo chí & phóng viên',
  commerce: 'Thương mại',
  visa_extension: 'Gia hạn thị thực',
  other: 'Mục đích khác',
  medical_treatment: 'Chữa bệnh',
  employment: 'Lao động',
  family_event: 'Sự kiện gia đình',
  tour_group: 'Đoàn du lịch',
};
