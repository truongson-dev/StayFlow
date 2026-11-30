import { describe, expect, it } from 'vitest';
import { businessPolicyValueSchemas, type BusinessPolicyKey } from '@repo/entities/configuration';
import { businessPolicyFieldErrors, taskSlaFieldErrors } from './field-errors';

describe('businessPolicyFieldErrors', () => {
  it('accepts a valid policy value', () => {
    expect(
      businessPolicyFieldErrors('task.processing_sla', { reminderMinutes: 10, escalationMinutes: 30 }, [
        'reminderMinutes',
        'escalationMinutes',
      ]),
    ).toEqual({});
  });

  it('words a missing number, a range and a cross-field rule on their fields', () => {
    expect(
      businessPolicyFieldErrors('task.processing_sla', { reminderMinutes: Number.NaN, escalationMinutes: 1 }, [
        'reminderMinutes',
        'escalationMinutes',
      ]),
    ).toEqual({
      reminderMinutes: { key: 'Nhập một số nguyên.' },
      escalationMinutes: { key: 'Nhập số không nhỏ hơn {0}.', values: [2] },
    });
    expect(
      businessPolicyFieldErrors('task.processing_sla', { reminderMinutes: 30, escalationMinutes: 10 }, [
        'reminderMinutes',
        'escalationMinutes',
      ]),
    ).toEqual({ escalationMinutes: { key: 'Báo quá hạn phải sau thời điểm nhắc xử lý. Nhập số phút lớn hơn.' } });
  });

  it('words times and patterned text', () => {
    expect(
      businessPolicyFieldErrors('stay.check_in_out', { checkIn: '25:00', checkOut: '12:00' }, ['checkIn', 'checkOut']),
    ).toEqual({ checkIn: { key: 'Nhập giờ theo định dạng 24 giờ, ví dụ 14:00.' } });
    expect(
      businessPolicyFieldErrors('finance.cash_shift_mode', { mode: 'DAILY', businessDayClosesAt: '13:00' }, [
        'mode',
        'businessDayClosesAt',
      ]),
    ).toEqual({ businessDayClosesAt: { key: 'Nhập giờ buổi sáng từ 00:00 đến 11:59.' } });
  });

  it('puts a refusal on a value the form does not show on its first field', () => {
    expect(
      businessPolicyFieldErrors('guest.identity_retention', { purgeAfterCheckoutHours: 0, unusedDeclarationDays: 30 }, [
        'unusedDeclarationDays',
      ]),
    ).toEqual({ unusedDeclarationDays: { key: 'Giá trị chưa hợp lệ, kiểm tra lại ô này.' } });
  });

  it('words a too-long text and a list value', () => {
    expect(businessPolicyFieldErrors('finance.cash_shift_mode', { mode: 'SOMETIMES' }, ['mode'])).toEqual({
      mode: { key: 'Chọn một giá trị trong danh sách.' },
    });
    expect(businessPolicyFieldErrors('booking.hold', { holdMinutes: 1441 }, ['holdMinutes'])).toEqual({
      holdMinutes: { key: 'Nhập số không lớn hơn {0}.', values: [1440] },
    });
  });

  it('never lets a policy schema refuse the value without a field error', () => {
    for (const [key, raw, fields] of [
      ['task.processing_sla', { reminderMinutes: 30, escalationMinutes: 10 }, ['reminderMinutes', 'escalationMinutes']],
      ['stay.overnight', { start: '10:00', end: '12:00' }, ['start', 'end']],
      ['booking.hold', { holdMinutes: 0 }, ['holdMinutes']],
      [
        'guest.identity_retention',
        { purgeAfterCheckoutHours: 0, unusedDeclarationDays: 30 },
        ['unusedDeclarationDays'],
      ],
      ['booking.hold', { holdMinutes: 30, extra: true }, ['holdMinutes']],
    ] satisfies [BusinessPolicyKey, Record<string, unknown>, string[]][]) {
      expect(businessPolicyValueSchemas[key].safeParse(raw).success).toBe(false);
      expect(Object.keys(businessPolicyFieldErrors(key, raw, fields)).length).toBeGreaterThan(0);
    }
  });
});

describe('taskSlaFieldErrors', () => {
  it('accepts whole minutes with the escalation after the reminder', () => {
    expect(taskSlaFieldErrors('5', '15')).toEqual({});
  });

  it('asks for digits, more than zero, and an escalation after the reminder', () => {
    expect(taskSlaFieldErrors('', '1.5')).toEqual({
      reminderMinutes: { key: 'Nhập số phút bằng chữ số, ví dụ 15.' },
      escalationMinutes: { key: 'Nhập số phút bằng chữ số, ví dụ 15.' },
    });
    expect(taskSlaFieldErrors('0', '10').reminderMinutes).toEqual({ key: 'Nhập số phút lớn hơn 0.' });
    expect(taskSlaFieldErrors('20', '10')).toEqual({
      escalationMinutes: { key: 'Thời gian chuyển lễ tân phải sau thời gian nhắc nhận việc. Nhập số phút lớn hơn.' },
    });
  });

  it('says why the schema refuses typed digits, in the wording of this form', () => {
    expect(taskSlaFieldErrors('5', '5')).toEqual({
      escalationMinutes: { key: 'Thời gian chuyển lễ tân phải sau thời gian nhắc nhận việc. Nhập số phút lớn hơn.' },
    });
    expect(taskSlaFieldErrors('5', '99999999999')).toEqual({
      escalationMinutes: { key: 'Nhập số không lớn hơn {0}.', values: [2147483647] },
    });
  });

  it('never lets the schema refuse typed minutes without a field error', () => {
    for (const { reminder, escalation } of [
      { reminder: '0', escalation: '10' },
      { reminder: '10', escalation: '0' },
      { reminder: '20', escalation: '10' },
      { reminder: '5', escalation: '99999999999' },
    ]) {
      const raw = { reminderMinutes: Number(reminder), escalationMinutes: Number(escalation) };
      expect(businessPolicyValueSchemas['task.sla'].safeParse(raw).success).toBe(false);
      expect(Object.keys(taskSlaFieldErrors(reminder, escalation)).length).toBeGreaterThan(0);
    }
  });
});
