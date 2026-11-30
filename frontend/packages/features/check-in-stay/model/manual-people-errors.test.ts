import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { emptyPerson, type ManualPerson } from '../manual-person';
import {
  manualCheckInField,
  manualEntryField,
  manualPeopleFieldErrors,
  manualPeopleFieldOrder,
  manualPeopleFieldValues,
} from './manual-people-errors';

const today = '2026-10-29';
const adult: ManualPerson = {
  ...emptyPerson(),
  fullName: 'Nguyễn Văn An',
  dateOfBirth: '1990-01-02',
  gender: 'male',
  documentNumber: '001090000001',
  address: '12 Lê Lợi, Huế',
  stayPurpose: 'leisure',
};

it('keys each guest problem to that guest so several guests share one form', () => {
  const entries = [
    { key: 'a', person: adult },
    { key: 'b', person: { ...adult, fullName: 'An 2', address: '' } },
  ];
  expect(manualPeopleFieldErrors(entries, today)).toEqual({
    'b.fullName': { key: 'Họ tên từ 2 đến 120 ký tự và không chứa chữ số.' },
    'b.address': { key: 'Địa chỉ từ 5 đến 300 ký tự.' },
  });
  expect(manualPeopleFieldErrors([entries[0]!], today)).toEqual({});
});

it('lists the fields guest by guest, so the first problem found is the first guest’s', () => {
  const order = manualPeopleFieldOrder([
    { key: 'a', person: adult },
    { key: 'b', person: adult },
  ]);
  expect(order[0]).toBe(manualEntryField('a', 'fullName'));
  expect(order.indexOf('b.fullName')).toBeGreaterThan(order.indexOf('a.stayPurposeDetail'));
});

it('names every field value under its guest', () => {
  const values = manualPeopleFieldValues([{ key: 'a', person: adult }]);
  expect(values[manualEntryField('a', 'fullName')]).toBe(adult.fullName);
  expect(values[manualEntryField('a', 'address')]).toBe(adult.address);
});

describe('a refused check-in', () => {
  const entries = [
    { key: 'a', person: adult },
    { key: 'b', person: adult },
  ];
  const refused = (code: string, field?: string) =>
    new ApiRequestError({
      kind: 'http',
      status: 409,
      message: 'refused',
      code,
      ...(field ? { params: { field } } : {}),
    });

  it.each([
    ['BOOKING_ROOM_NOT_AVAILABLE', undefined, 'roomId'],
    ['BOOKING_ROOM_NOT_READY', undefined, 'roomId'],
    ['BOOKING_ROOM_CAPACITY_EXCEEDED', undefined, 'people'],
    ['VALIDATION_FAILED', 'roomId', 'roomId'],
    ['VALIDATION_FAILED', 'people', 'people'],
    ['VALIDATION_FAILED', 'people[0].fullName', 'a.fullName'],
    ['VALIDATION_FAILED', 'people[1].ageGroup', 'b.dateOfBirth'],
    ['BOOKING_GUEST_ALREADY_ASSIGNED', 'people[1]', 'b.fullName'],
    ['VALIDATION_FAILED', 'people[5].fullName', 'people'],
    ['BOOKING_ALREADY_CHECKED_IN', undefined, undefined],
    ['VALIDATION_FAILED', 'note', undefined],
  ])('%s on %s points at %s', (code, field, target) => {
    expect(manualCheckInField(refused(code, field), entries)).toBe(target);
  });

  it('names nothing for no error or one that never reached the server', () => {
    expect(manualCheckInField(null, entries)).toBeUndefined();
    expect(manualCheckInField(new ApiRequestError({ kind: 'network', message: 'offline' }), entries)).toBeUndefined();
  });
});
