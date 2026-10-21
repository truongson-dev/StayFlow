import { describe, expect, it } from 'vitest';
import { canOpenTaskChat, canWriteTaskChat, type TaskChatActor, type TaskChatTask } from './task-chat-access';

const send = 'communication.message.send';
const guestRequest: TaskChatTask = {
  status: 'claimed',
  reservationId: 'stay',
  createdByStaffId: null,
  origin: 'manual',
  ownerStaffId: 'maid',
};
const personas = {
  assignee: { type: 'STAFF', id: 'maid', roleCodes: ['housekeeper'], permissionCodes: [send] },
  pool: { type: 'STAFF', id: 'pool', roleCodes: ['housekeeper'], permissionCodes: [send] },
  reception: { type: 'STAFF', id: 'desk', roleCodes: ['receptionist'], permissionCodes: [send, 'task.task.assign'] },
  manager: { type: 'STAFF', id: 'boss', roleCodes: ['manager'], permissionCodes: [send] },
  owner: { type: 'OWNER', id: 'owner', roleCodes: [], permissionCodes: [send] },
} satisfies Record<string, TaskChatActor>;

describe('guest request chat access', () => {
  it('opens for the holder and the hotel administrators only', () => {
    expect(canOpenTaskChat(personas.assignee, guestRequest)).toBe(true);
    expect(canOpenTaskChat(personas.manager, guestRequest)).toBe(true);
    expect(canOpenTaskChat(personas.owner, guestRequest)).toBe(true);
    // Reception that does not hold the request and the pool never see a tab the backend refuses.
    expect(canOpenTaskChat(personas.reception, guestRequest)).toBe(false);
    expect(canOpenTaskChat(personas.pool, guestRequest)).toBe(false);
    expect(canOpenTaskChat(null, guestRequest)).toBe(false);
    expect(canOpenTaskChat(personas.manager, undefined)).toBe(false);
  });

  it('lets administrators in whether or not anybody holds the request', () => {
    const waiting: TaskChatTask = { ...guestRequest, status: 'broadcasted', ownerStaffId: null };
    expect(canOpenTaskChat(personas.manager, waiting)).toBe(true);
    expect(canOpenTaskChat(personas.owner, waiting)).toBe(true);
    expect(canOpenTaskChat(personas.assignee, waiting)).toBe(false);
  });

  it('keeps tasks without a guest conversation closed to everybody', () => {
    for (const task of [
      { ...guestRequest, createdByStaffId: 'desk' },
      { ...guestRequest, reservationId: null },
      { ...guestRequest, origin: 'checkout_inspection' },
    ]) {
      for (const actor of Object.values(personas)) expect(canOpenTaskChat(actor, task)).toBe(false);
    }
  });

  it('writes while the request is open and the actor may send messages', () => {
    for (const actor of [personas.assignee, personas.manager, personas.owner]) {
      expect(canWriteTaskChat(actor, guestRequest)).toBe(true);
      expect(canWriteTaskChat({ ...actor, permissionCodes: [] }, guestRequest)).toBe(false);
    }
    expect(canWriteTaskChat(personas.reception, guestRequest)).toBe(false);
  });

  it.each(['completed', 'cancelled_by_guest', 'cancelled_by_reception'] as const)(
    'reads but no longer writes a %s request',
    (status) => {
      const finished = { ...guestRequest, status };
      for (const actor of [personas.assignee, personas.manager, personas.owner]) {
        expect(canOpenTaskChat(actor, finished)).toBe(true);
        expect(canWriteTaskChat(actor, finished)).toBe(false);
      }
    },
  );
});
