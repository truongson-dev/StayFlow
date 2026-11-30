import { describe, expect, it } from 'vitest';
import { auditGroup, auditGroups, auditTitle, entityLabel, fieldLabels, scalarText } from './audit-copy';

describe('hotel audit presentation', () => {
  it('keeps cashier shifts apart from staff duty and PMS changes apart from manual catalog edits', () => {
    expect(auditGroups).toHaveLength(15);
    expect(auditGroup('booking.room_checked_in')).toBe('stay');
    expect(auditGroup('staff.work_shift.expire')).toBe('shift');
    expect(auditGroup('finance.cash_shift.closed')).toBe('finance');
    expect(auditGroup('property.pms.sync.room')).toBe('configuration');
    expect(auditGroup('property.room.update')).toBe('property');
    expect(auditGroup('booking.housekeeping_preference_changed')).toBe('task');
  });
  it('describes receipt of handed-over money separately from collecting cash from the guest', () => {
    expect(auditTitle('service.cash_received')).toBe('Nhận tiền bàn giao');
    expect(auditTitle('service.cash_collected')).toBe('Thu tiền mặt của khách');
  });
  it('does not expose raw event codes or JSON as fallback copy', () => {
    expect(auditTitle('configuration.future_change')).not.toContain('future_change');
    expect(scalarText({ active: true }, 'vi-VN')).toBe('Đang hoạt động: Có');
  });
});

it('names document view and correction events and their changed document fields', () => {
  expect(auditTitle('guest.identity_viewed')).toBe('Xem giấy tờ khách');
  expect(auditTitle('guest.identity_corrected')).toBe('Sửa giấy tờ khách');
  expect(entityLabel('guest_identity')).toBe('giấy tờ khách');
  expect(fieldLabels.documentNumber).toBe('Số giấy tờ');
  expect(fieldLabels.documentType).toBe('Loại giấy tờ');
});

it('names a debt contact change without exposing its values', () => {
  expect(fieldLabels.contactChanged).toBe('Thông tin liên lạc đã thay đổi');
});
