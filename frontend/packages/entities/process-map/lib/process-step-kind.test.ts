import { describe, expect, it } from 'vitest';
import { processStepKind } from './process-step-kind';

const kind = (name: string, type = 'userTask') => processStepKind({ type, name });

describe('process step kind', () => {
  it('names the check-in steps by what they do, the action before the object it acts on', () => {
    expect(kind('Truy cập PWA StayFlow dành cho khách đăng ký check-in')).toBe('app');
    expect(kind('Thực hiện khai báo thông tin cá nhân')).toBe('form');
    expect(kind('Thêm người đi cùng trên cùng máy')).toBe('guests');
    expect(kind('Bấm “Tạo mã check-in” – hệ thống sinh mã QR định danh')).toBe('qr');
    expect(kind('Phân loại luồng khách')).toBe('route');
    expect(kind('Đối sánh thông tin trên màn hình với giấy tờ thực tế của khách và thông tin đặt phòng')).toBe(
      'verify',
    );
    expect(kind('Sửa thông tin khách trực tiếp trên Extension')).toBe('edit');
    expect(kind('Kiểm tra trạng thái phòng trên hệ thống nội bộ của khách sạn và chọn phòng')).toBe('room');
    expect(kind('Gán các khách lưu trú vào phòng đã được chọn')).toBe('assign');
    expect(kind('Xác nhận approve check-in trên Extension')).toBe('approve');
    expect(kind('Cấp mã QR truy cập hệ thống StayFlow PWA cho khách lưu trú')).toBe('handover');
    expect(kind('Dọn phòng sau khi khách trả phòng')).toBe('clean');
  });
  it('bounds Vietnamese words, so a syllable inside another word never matches', () => {
    expect(kind('Truy cập hệ thống')).toBe('app');
    expect(kind('Phòngxyz')).toBe('person');
  });
  it('gives the system its own kind and an unknown step a person', () => {
    expect(kind('Kích hoạt trạng thái in-house', 'serviceTask')).toBe('system');
    expect(kind('Chờ')).toBe('person');
    expect(processStepKind({ type: 'userTask', name: null })).toBe('person');
  });
});
