import { expect, it } from 'vitest';
import { isRegistrationWindowValid, registrationRoomState } from './registration-policy';

const now = Date.parse('2026-09-12T15:00:00Z');
it('rejects missing, inverted, equal and expired windows but permits past arrival', () => {
  for (const [start, end] of [
    ['', '2026-09-13T11:00:00Z'],
    ['2026-09-13T11:00:00Z', '2026-09-13T11:00:00Z'],
    ['2026-09-14T11:00:00Z', '2026-09-13T11:00:00Z'],
    ['2026-09-12T13:00:00Z', '2026-09-12T14:00:00Z'],
  ]) {
    expect(isRegistrationWindowValid(start!, end!, now)).toBe(false);
  }
  expect(isRegistrationWindowValid('2026-09-12T13:00:00Z', '2026-09-13T11:00:00Z', now)).toBe(true);
  expect(isRegistrationWindowValid('2026-09-13T13:00:00Z', '2026-09-14T11:00:00Z', now)).toBe(true);
});
it('allows inspecting occupied rooms but blocks registration, including future stays', () => {
  const context = { active: true, statusCode: 'READY', statusRequired: true };
  expect(registrationRoomState(context, now)).toMatchObject({ selectable: true, canRegister: true, occupied: false });
  expect(registrationRoomState({ ...context, statusCode: 'OCCUPIED' }, now)).toMatchObject({
    selectable: true,
    canRegister: false,
    occupied: true,
    showStay: false,
  });
  const stay = {
    id: 'stay',
    code: 'AB12CD34',
    roomId: 'room',
    startsAt: '2026-09-13T00:00:00Z',
    expiresAt: '2026-09-14T00:00:00Z',
  };
  expect(registrationRoomState({ ...context, stay }, now)).toMatchObject({
    selectable: true,
    canRegister: false,
    showStay: true,
    scheduled: true,
    occupied: false,
  });
  expect(registrationRoomState({ ...context, stay }, Date.parse(stay.startsAt))).toMatchObject({
    scheduled: false,
    occupied: true,
    canRegister: false,
  });
  expect(registrationRoomState({ ...context, stay }, Date.parse(stay.expiresAt))).toMatchObject({
    canRegister: true,
    showStay: false,
  });
  expect(registrationRoomState({ ...context, statusCode: 'OCCUPIED', stay }, Date.parse(stay.expiresAt))).toMatchObject(
    { canRegister: false, showStay: true },
  );
});
it('blocks inactive, maintenance and required-but-unavailable status data', () => {
  const context = { active: true, statusCode: 'READY', statusRequired: true };
  for (const change of [
    { active: false },
    { statusCode: 'MAINTENANCE' },
    { statusCode: undefined },
    { statusFailed: true },
  ]) {
    expect(registrationRoomState({ ...context, ...change }, now)).toMatchObject({
      selectable: false,
      canRegister: false,
    });
  }
  expect(registrationRoomState({ active: true, statusRequired: false }, now).selectable).toBe(true);
});
