import { expect, it } from 'vitest';
import {
  asksDeclarationPayment,
  declarationPaymentFieldErrors,
  declarationPeopleFieldErrors,
  declarationTripFieldErrors,
} from './field-errors';
import { emptyPersonDraft } from '@repo/entities/checkin-group';

const answered = {
  selectingStay: false,
  stayChosen: true,
  stayValid: true,
  purpose: 'leisure',
  purposeDetail: '',
  roomTypeGone: false,
} as const;

it('asks each unanswered trip question once, in screen order', () => {
  expect(declarationTripFieldErrors(answered)).toEqual({});
  expect(declarationTripFieldErrors({ ...answered, stayChosen: false, purpose: '', roomTypeGone: true })).toEqual({
    stay: { key: 'Vui lòng chọn ngày nhận và trả phòng.' },
    purpose: { key: 'Vui lòng chọn một mục.' },
    roomType: { key: 'Hạng phòng bạn chọn đã hết hoặc thay đổi. Vui lòng chọn lại hoặc nhờ lễ tân tư vấn.' },
  });
  expect(declarationTripFieldErrors({ ...answered, selectingStay: true }).stay).toEqual({
    key: 'Vui lòng chọn ngày trả phòng.',
  });
  expect(declarationTripFieldErrors({ ...answered, stayValid: false }).stay).toEqual({
    key: 'Vui lòng chọn lại ngày nhận và trả phòng trong khoảng khách sạn cho phép.',
  });
  expect(declarationTripFieldErrors({ ...answered, purpose: 'other' })).toEqual({
    purposeDetail: { key: 'Vui lòng nhập lý do lưu trú chi tiết.' },
  });
});

it('asks a group how it pays only at a hotel that holds its money', () => {
  expect(asksDeclarationPayment({ hotelAsks: true, companions: 1 })).toBe(true);
  expect(asksDeclarationPayment({ hotelAsks: true, companions: 0 })).toBe(false);
  expect(asksDeclarationPayment({ hotelAsks: false, companions: 3 })).toBe(false);
});

it('needs an answer only when the group is asked how it pays, with nothing assumed', () => {
  expect(declarationPaymentFieldErrors({ asked: false, paymentMode: null })).toEqual({});
  expect(declarationPaymentFieldErrors({ asked: true, paymentMode: null })).toEqual({
    paymentMode: { key: 'Vui lòng chọn một mục.' },
  });
  expect(declarationPaymentFieldErrors({ asked: true, paymentMode: 'SHARED_STAY' })).toEqual({});
});

it('names each refused field of each declared person', () => {
  const errors = declarationPeopleFieldErrors(
    [{ key: 'representative', person: emptyPersonDraft(), role: 'REPRESENTATIVE' }],
    ['fullName', 'dateOfBirth'],
    '2026-10-29',
    (key, field) => `people.${key}.${field}`,
  );
  expect(errors).toMatchObject({
    'people.representative.fullName': { key: 'Vui lòng nhập họ và tên.' },
    'people.representative.dateOfBirth': { key: 'Vui lòng chọn ngày sinh.' },
  });
});
