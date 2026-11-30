import { expect, it } from 'vitest';
import { permissionSummary } from './permission-summary';

const source = (key: string, ...values: unknown[]) => key.replace(/\{(\d+)\}/g, (_, i: string) => String(values[+i]));
const tell = (codes: string[]) => permissionSummary(codes, { translate: source, locale: 'vi-VN' });
const told = (codes: string[]) => tell(codes).map(({ title, sentences }) => [title, sentences]);

it('tells the grants as plain sentences grouped by work, as the approved screen does', () => {
  expect(
    told([
      'booking.booking.create',
      'booking.booking.update',
      'booking.booking.cancel',
      'task.task.read',
      'task.task.create',
      'task.task.claim',
      'task.task.assign',
      'task.task.complete',
      'task.evidence.read',
      'finance.cash_shift.read',
      'finance.cash_shift.open',
      'finance.cash_shift.close',
      'finance.debt.read',
      'reporting.report.read',
      'configuration.business_policy.read',
      'configuration.system_flag.read',
      'authorization.permission.read',
    ]),
  ).toEqual([
    ['Đặt phòng', ['Tạo, cập nhật và hủy đặt phòng.']],
    ['Công việc', ['Xem, tạo, nhận, phân công và hoàn thành công việc.', 'Xem bằng chứng hoàn thành.']],
    ['Thu chi', ['Xem, mở và đóng ca thu ngân.', 'Xem công nợ.']],
    ['Báo cáo', ['Xem báo cáo.']],
    ['Cấu hình', ['Xem cấu hình nghiệp vụ, cấu hình hệ thống và danh mục quyền.']],
  ]);
});

it('does not depend on the order or repetition of the codes', () => {
  expect(told(['task.task.complete', 'task.task.read', 'task.task.read', 'task.task.claim'])).toEqual([
    ['Công việc', ['Xem, nhận và hoàn thành công việc.']],
  ]);
  expect(tell([])).toEqual([]);
});

it('keeps a grant whose action does not read as a verb before its noun as a sentence of its own', () => {
  expect(told(['booking.booking.read', 'finance.cash_entry.void', 'finance.business_day.close'])).toEqual([
    ['Đặt phòng', ['Xem đặt phòng.']],
    ['Thu chi', ['Hủy phiếu thu chi.', 'Chốt ngày kinh doanh.']],
  ]);
  expect(told(['booking.stay.check_in', 'booking.stay.check_out'])).toEqual([
    ['Lưu trú và khách', ['Nhận phòng và trả phòng.']],
  ]);
});

it('lists a grant the catalog does not know yet under its own name instead of dropping it', () => {
  expect(told(['future.resource.action', 'task.task.read', 'task.task.explode'])).toEqual([
    ['Công việc', ['Xem công việc.']],
    ['Quyền khác', ['future.resource.action', 'task.task.explode']],
  ]);
});

it('joins a list with the conjunction of the language and puts the noun where the translation says', () => {
  const korean = (key: string, ...values: unknown[]) =>
    ({ '{0} {1}.': '{1} {0}.', 'Đặt phòng': '예약', 'đặt phòng': '예약', Tạo: '생성', 'Cập nhật': '수정' })[
      key
    ]?.replace(/\{(\d+)\}/g, (_, i: string) => String(values[+i])) ?? key;
  expect(
    permissionSummary(['booking.booking.create', 'booking.booking.update'], { translate: korean, locale: 'ko-KR' }),
  ).toEqual([{ title: '예약', sentences: ['예약 생성 및 수정.'] }]);
});
