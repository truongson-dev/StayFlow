import type { DocumentType } from '../model/person-draft';

/** Vietnamese business copy; applications own translation and rendering. */
export const documentTypeLabels: Record<DocumentType, string> = {
  cccd: 'CCCD',
  cmnd: 'CMND',
  driving_license: 'Giấy phép lái xe',
  passport: 'Hộ chiếu',
  birth_certificate: 'Giấy khai sinh',
  health_insurance: 'Bảo hiểm y tế',
  personal_identifier_notice: 'Thông báo số định danh cá nhân',
};
