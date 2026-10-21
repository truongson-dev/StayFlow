import { describe, expect, it } from 'vitest';
import { createConfigureFloor } from '../../packages/features/configure-floor/index';
import { createConfigureRoomType } from '../../packages/features/configure-room-type/index';
import { createConfigureRoomStatus } from '../../packages/features/configure-room-status/index';
import { createConfigureRoom } from '../../packages/features/configure-room/index';
import { createPropertyApi } from '../../packages/entities/property/index';
import { createRecoverPassword } from '../../packages/features/recover-password/index';
import { unwrapApiResult } from '../../packages/shared/api/index';
import { accommodationId, clearMail, fixturePassword, inHouseStay, mailCode, mutate, runtime } from './live-fixtures';
import { createConfigureSystemFlagFeature } from '../../packages/features/configure-system-flag/index';
import { createConfigureBusinessPolicyFeature } from '../../packages/features/configure-business-policy/index';
import { createCreateStaffFeature } from '../../packages/features/create-staff/index';
import { changeStaffStatusMutationOptions } from '../../packages/features/change-staff-status/index';
import { createGrantPermissions } from '../../packages/features/grant-permissions/index';
import { createRevokePermissions } from '../../packages/features/revoke-permissions/index';
import { createApplyStaffRoles } from '../../packages/features/apply-staff-roles/index';
import { createSetStaffDelegations } from '../../packages/features/set-staff-delegations/index';
import { createAccessApi } from '../../packages/entities/access/index';
import { createAdoptGuestSession } from '../../packages/features/adopt-guest-session/index';
import { generateReservationQrMutationOptions } from '../../packages/features/generate-reservation-qr/index';
import { createTaskMutationOptions } from '../../packages/features/create-task/index';
import { startServiceRequestCaseMutationOptions } from '../../packages/features/start-service-request-case/index';
import { claimTaskMutationOptions } from '../../packages/features/claim-task/index';
import { cancelTaskMutationOptions } from '../../packages/features/cancel-task/index';
import { completeTaskMutationOptions } from '../../packages/features/complete-task/index';
import { uploadTaskAttachmentMutationOptions } from '../../packages/features/upload-task-attachment/index';
import { createTaskApi } from '../../packages/entities/task/index';
import { createBrowserMultipartPort, browserFileInput } from '../../app/extension/src/shared/platform/files/index';
import { createChannel } from '../../packages/features/create-channel/index';
import { updateChannel } from '../../packages/features/update-channel/index';
import { archiveChannel } from '../../packages/features/archive-channel/index';
import { createSendMessageActions } from '../../packages/features/send-message/index';
import { editMessage } from '../../packages/features/edit-message/index';
import { createConversationApi, createConversationSubscription } from '../../packages/entities/conversation/index';
import { createEventStreamClient } from '../../packages/shared/api/index';
import { createVoiceControlActions } from '../../packages/features/control-voice-channel/index';
import { createVoiceParticipationActions } from '../../packages/features/participate-voice-channel/index';
import { createVoiceHistoryApi } from '../../packages/entities/voice-session/index';
import { createPushDeviceActions } from '../../packages/features/push-device-registration/index';
import { required } from './live-fixtures';
import { createAccommodationMutationOptions } from '../../packages/features/create-accommodation/index';
import { updateAccommodationMutationOptions } from '../../packages/features/update-accommodation/index';
import { createChangeAccommodationAvailability } from '../../packages/features/change-accommodation-availability/index';
import { updateReservationExpiryMutationOptions } from '../../packages/features/update-reservation-expiry/index';
import { extendReservationMutationOptions } from '../../packages/features/extend-reservation/index';
import { registerReservationMutationOptions } from '../../packages/features/register-reservation/index';
import { stopWorkShiftMutationOptions } from '../../packages/features/stop-work-shift/index';
import { createConfigurationApi } from '../../packages/entities/configuration/index';
import { createStaffApi } from '../../packages/entities/staff/index';
import { createManagedReservationApi, createReservationApi } from '../../packages/entities/reservation/index';
import { assignTaskMutationOptions } from '../../packages/features/assign-task/index';

function pngFile() {
  const bytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0a8AAAAASUVORK5CYII=',
    'base64',
  );
  return browserFileInput(new File([bytes], 'evidence.png', { type: 'image/png' }));
}

// Run serially: each challenge is read from an isolated, cleared local mail sink.
describe.skipIf(!process.env.FE_HEADLESS_LIVE_URL).sequential('disposable backend: public headless features', () => {
  it('OTP sign-in uses actual mail delivery and creates a session independently of duty', async () => {
    const app = runtime();
    try {
      await clearMail();
      await app.signIn.requestEmailOtp({
        type: 'STAFF',
        email: 'lan.le@songhan.diid.vn',
        password: fixturePassword,
      });
      const result = await app.signIn.verifyEmailOtp(await mailCode('lan.le@songhan.diid.vn'));
      expect(result.status).toBe('AUTHENTICATED');
      expect(app.sessionStore.getState().session !== null).toBe(true);
    } finally {
      await app.dispose();
    }
  }, 30_000);

  it('catalog CRUD and fixed room status codes preserve real response contracts', async () => {
    const app = runtime();
    try {
      await app.login('owner');
      const dependencies = app.dependencies();
      const floors = createConfigureFloor(dependencies);
      const types = createConfigureRoomType(dependencies);
      const statuses = createConfigureRoomStatus(dependencies);
      const rooms = createConfigureRoom(dependencies);
      const floor = await floors.create({ code: 'LIVE-F', name: 'Live floor', sortOrder: 3 });
      const type = await types.create({
        code: 'LIVE-T',
        name: 'Live room type',
        standardAdult: 1,
        standardChildren: 0,
        maxAdult: 2,
        maxChildren: 0,
      });
      const api = createPropertyApi(app.client);
      await expect(statuses.create({ code: 'LIVE-S', name: 'Invalid status', sortOrder: 3 })).rejects.toMatchObject({
        error: { kind: 'http', status: 400 },
      });
      const status = unwrapApiResult(await api.listRoomStatuses(accommodationId)).items.find(
        (item) => item.code === 'READY',
      );
      if (!status) throw new Error('Expected seeded READY room status');
      const input = { code: 'LIVE-R', name: null, floorId: floor.id, roomTypeId: type.id, roomStatusId: status.id };
      const room = await rooms.create(input);
      const updated = await rooms.update({ id: room.id, input: { ...input, name: 'Live room' } });
      expect(updated.name).toBe('Live room');
      expect(
        (await floors.update({ id: floor.id, input: { code: 'LIVE-F', name: 'Updated floor', sortOrder: 5 } })).name,
      ).toBe('Updated floor');
      expect(
        (
          await types.update({
            id: type.id,
            input: {
              code: 'LIVE-T',
              name: 'Updated type',
              standardAdult: 1,
              standardChildren: 0,
              maxAdult: 2,
              maxChildren: 1,
            },
          })
        ).maxChildren,
      ).toBe(1);
      expect(unwrapApiResult(await api.getRoom(accommodationId, room.id)).id).toBe(room.id);
      expect(unwrapApiResult(await api.getFloor(accommodationId, floor.id)).id).toBe(floor.id);
      expect(unwrapApiResult(await api.getRoomType(accommodationId, type.id)).id).toBe(type.id);
      expect(unwrapApiResult(await api.getRoomStatus(accommodationId, status.id)).id).toBe(status.id);
      expect(unwrapApiResult(await api.getAccommodation(accommodationId)).id).toBe(accommodationId);
      expect(unwrapApiResult(await api.listAccommodations()).items.some((item) => item.id === accommodationId)).toBe(
        true,
      );
      expect(
        unwrapApiResult(await api.listRooms(accommodationId, { size: 100 })).items.some((item) => item.id === room.id),
      ).toBe(true);
      expect(unwrapApiResult(await api.listFloors(accommodationId)).items.some((item) => item.id === floor.id)).toBe(
        true,
      );
      expect(unwrapApiResult(await api.listRoomTypes(accommodationId)).items.some((item) => item.id === type.id)).toBe(
        true,
      );
      expect(
        unwrapApiResult(await api.listRoomStatuses(accommodationId)).items.some((item) => item.id === status.id),
      ).toBe(true);
      for (const [feature, id] of [
        [rooms, room.id],
        [floors, floor.id],
        [types, type.id],
      ] as const) {
        await clearMail();
        const deleted = await feature.delete(id);
        expect(deleted.isActive).toBe(false);
      }
      const foreign = await createPropertyApi(app.client).getRoom('dev-hotel-b', 'dev-room-b');
      expect(foreign.ok).toBe(false);
    } finally {
      await app.dispose();
    }
  }, 30_000);

  it('owner cannot create a property while updates and proof-bound suspend/resume retain the owner session', async () => {
    const app = runtime();
    try {
      await app.login('owner');
      const current = unwrapApiResult(await createPropertyApi(app.client).getAccommodation(accommodationId));
      const input = {
        code: current.code,
        name: current.name,
        type: current.type,
        address: current.address,
        hotline: current.hotline,
        email: current.email,
      };
      await expect(
        mutate(app.queryClient, createAccommodationMutationOptions(app.dependencies()), {
          accommodation: { ...input, code: 'LIVE-HOTEL' },
          ownerId: current.ownerId,
        }),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 403 } });
      const dependencies = { ...app.dependencies(), accommodationId };
      expect(
        (
          await mutate(app.queryClient, updateAccommodationMutationOptions(dependencies), {
            ...input,
            name: 'Live updated hotel',
          })
        ).name,
      ).toBe('Live updated hotel');
      const feature = createChangeAccommodationAvailability({
        ...dependencies,
        onAvailabilityChanged: () => undefined,
      });
      await clearMail();
      await feature.requestSuspend();
      expect((await feature.suspend(await mailCode('tung.nguyen@songhan.diid.vn'))).status).toBe('suspended');
      expect(app.sessionStore.getState().session !== null).toBe(true);
      await clearMail();
      expect((await feature.resume()).status).toBe('active');
    } finally {
      await app.dispose();
    }
  }, 30_000);

  it('password recovery handles accepted challenge and empty 204, then restores fixture password', async () => {
    const app = runtime();
    const recovery = createRecoverPassword(app);
    try {
      await clearMail();
      await recovery.requestReset({ email: 'anh.dang@annhien.diid.vn' });
      await recovery.resetPassword({ code: await mailCode('anh.dang@annhien.diid.vn'), password: fixturePassword });
      expect(app.sessionStore.getState().session === null).toBe(true);
    } finally {
      recovery.dispose();
      await app.dispose();
    }
  }, 30_000);

  it('configuration challenges write overrides and delete returns DEFAULT effective values', async () => {
    const app = runtime();
    try {
      await app.login('owner');
      const scope = app.dependencies();
      const dependencies = { ...scope, getSessionScope: scope.getScope };
      const flag = createConfigureSystemFlagFeature(dependencies);
      const policy = createConfigureBusinessPolicyFeature(dependencies);
      for (const [collection, key] of [
        ['system-flags', 'task.sla.reminder_enabled'],
        ['business-policies', 'task.sla'],
      ] as const) {
        const api = createConfigurationApi(app.client, accommodationId, collection);
        expect(unwrapApiResult(await api.catalog()).key).toBe(key);
        expect(unwrapApiResult(await api.detail(key)).source).toBe('DEFAULT');
        expect(Array.isArray(unwrapApiResult(await api.list()))).toBe(true);
      }
      await clearMail();
      expect((await mutate(app.queryClient, flag.createMutationOptions, { enabled: false })).enabled).toBe(false);
      expect((await mutate(app.queryClient, flag.updateMutationOptions, { enabled: true })).enabled).toBe(true);
      expect((await mutate(app.queryClient, flag.deleteMutationOptions, undefined)).source).toBe('DEFAULT');
      expect(
        (
          await mutate(app.queryClient, policy.createMutationOptions, {
            value: { reminderMinutes: 3, escalationMinutes: 6 },
          })
        ).source,
      ).toBe('STORED');
      const updated = await mutate(app.queryClient, policy.updateMutationOptions, {
        value: { reminderMinutes: 4, escalationMinutes: 8 },
      });
      expect(updated.key === 'task.sla' ? updated.value?.reminderMinutes : undefined).toBe(4);
      expect((await mutate(app.queryClient, policy.deleteMutationOptions, undefined)).source).toBe('DEFAULT');
    } finally {
      await app.dispose();
    }
  }, 30_000);

  it('staff initial roles, revision-bound authorization changes, manager proof and activation', async () => {
    const app = runtime();
    try {
      await app.login('owner');
      const scope = app.dependencies();
      const dependencies = { ...scope, getSessionScope: scope.getScope };
      const staff = createCreateStaffFeature(dependencies);
      const created = await mutate(app.queryClient, staff.createMutationOptions, {
        email: 'live.staff@example.test',
        name: 'Live staff',
        password: fixturePassword,
        roleCode: 'housekeeper',
      });
      const access = createAccessApi(app.client);
      expect(unwrapApiResult(await access.getPermissions()).length > 0).toBe(true);
      expect(unwrapApiResult(await access.getRoleTemplates()).some((role) => role.code === 'housekeeper')).toBe(true);
      let current = unwrapApiResult(await access.getStaffAccess(accommodationId, created.id));
      const authorization = {
        client: app.client,
        queryClient: app.queryClient,
        staffId: created.id,
        getContext: () => ({
          sessionScope: scope.sessionScope,
          accommodationId,
          actorId: 'dev-owner-a',
          actorType: 'OWNER',
        }),
      };
      const grant = createGrantPermissions(authorization);
      await clearMail();
      current = await grant.submit({ permissionCodes: ['property.room.read'], expectedRevision: current.revision });
      expect(current.permissionCodes.includes('property.room.read')).toBe(true);
      const revoke = createRevokePermissions(authorization);
      await clearMail();
      current = await revoke.submit({ permissionCodes: ['property.room.read'], expectedRevision: current.revision });
      expect(current.permissionCodes.includes('property.room.read')).toBe(false);
      const roles = createApplyStaffRoles(authorization);
      await clearMail();
      current = await roles.submit({ roleCodes: ['receptionist'], expectedRevision: current.revision });
      const delegation = createSetStaffDelegations(authorization);
      await clearMail();
      current = await delegation.submit({
        delegatablePermissionCodes: ['property.room.read'],
        expectedRevision: current.revision,
      });
      expect(current.delegatablePermissionCodes.includes('property.room.read')).toBe(true);
      await expect(
        grant.submit({ permissionCodes: ['property.room.read'], expectedRevision: current.revision - 1 }),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 409 } });
      expect(unwrapApiResult(await access.getChanges(accommodationId, { staffId: created.id })).items.length >= 4).toBe(
        true,
      );
      expect(
        unwrapApiResult(
          await createStaffApi(app.client).listStaff(accommodationId, { email: created.email }),
        ).items.some((item) => item.id === created.id),
      ).toBe(true);
      expect(
        Array.isArray(unwrapApiResult(await createStaffApi(app.client).listActivities(accommodationId)).items),
      ).toBe(true);
      const status = changeStaffStatusMutationOptions({
        ...dependencies,
        actorStaffId: null,
        onSessionRevoked: () => undefined,
      });
      expect((await mutate(app.queryClient, status, { staffId: created.id, active: false })).active).toBe(false);
      expect((await mutate(app.queryClient, status, { staffId: created.id, active: true })).active).toBe(true);
      await clearMail();
      await staff.requestChallenge({
        email: 'live.manager@example.test',
        name: 'Live manager',
        password: fixturePassword,
        roleCode: 'manager',
      });
      expect(
        (await mutate(app.queryClient, staff.confirmMutationOptions, await mailCode('tung.nguyen@songhan.diid.vn'))).id
          .length > 0,
      ).toBe(true);
    } finally {
      await app.dispose();
    }
  }, 30_000);

  it('isolated guest QR adoption, cancel, staff claim, evidence upload/download and completion', async () => {
    const staff = runtime();
    const guest = runtime();
    const manager = runtime();
    const reception = runtime();
    const external = runtime('b');
    try {
      await manager.login('manager');
      await staff.login('housekeeper');
      await reception.login('receptionist');
      const stay = await inHouseStay(manager, 'GUEST-QR', 'Lê Thị Thu Trang');
      expect(
        unwrapApiResult(await createReservationApi(manager.client).getReservation(accommodationId, stay.reservationId))
          .roomId,
      ).toBe(stay.roomId);
      const managed = createManagedReservationApi(manager.client);
      const current = unwrapApiResult(await managed.detail(accommodationId, stay.reservationId));
      expect(current).toMatchObject({
        id: stay.reservationId,
        bookingId: stay.bookingId,
        roomId: stay.roomId,
        status: 'IN_HOUSE',
      });
      const expiresAt = new Date(Math.floor(Date.now() / 1000) * 1000 + 86_400_000).toISOString();
      // Legacy expiry edits cannot bypass native pricing. Native stays, including booking-backed ones, use extend-reservation.
      await expect(
        mutate(
          manager.queryClient,
          updateReservationExpiryMutationOptions({ ...manager.dependencies(), reservationId: stay.reservationId }),
          { expiresAt },
        ),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 409, code: 'RESERVATION_BOOKING_OWNED' } });
      expect(unwrapApiResult(await managed.detail(accommodationId, stay.reservationId)).checkOut).toBe(
        current.checkOut,
      );
      const nativeCheckOut = new Date(Date.parse(current.checkOut) + 86_400_000).toISOString();
      const nativeExtended = await mutate(
        manager.queryClient,
        extendReservationMutationOptions(manager.dependencies()),
        { reservationId: stay.reservationId, checkOut: nativeCheckOut },
      );
      expect(nativeExtended).toMatchObject({
        id: stay.reservationId,
        bookingId: stay.bookingId,
        roomId: stay.roomId,
        status: 'IN_HOUSE',
      });
      expect(Date.parse(nativeExtended.checkOut)).toBe(Date.parse(nativeCheckOut));
      const nativeReadback = unwrapApiResult(await managed.detail(accommodationId, stay.reservationId));
      expect(nativeReadback).toMatchObject({
        id: stay.reservationId,
        bookingId: stay.bookingId,
        roomId: stay.roomId,
        status: 'IN_HOUSE',
      });
      expect(Date.parse(nativeReadback.checkOut)).toBe(Date.parse(nativeCheckOut));
      expect(
        Date.parse(
          unwrapApiResult(
            await createReservationApi(manager.client).getReservation(accommodationId, stay.reservationId),
          ).expiresAt,
        ),
      ).toBe(Date.parse(nativeCheckOut));
      // Hotel B's external PMS retains the legacy direct-expiry workflow.
      await external.login('manager');
      const registered = await mutate(
        external.queryClient,
        registerReservationMutationOptions(external.dependencies()),
        { roomId: 'dev-room-b-105', expiresAt },
      );
      const extendedTo = new Date(Date.parse(expiresAt) + 86_400_000).toISOString();
      const extended = await mutate(
        external.queryClient,
        updateReservationExpiryMutationOptions({
          ...external.dependencies(),
          reservationId: registered.reservation.id,
        }),
        { expiresAt: extendedTo },
      );
      expect([extended.id, Date.parse(extended.expiresAt)]).toEqual([
        registered.reservation.id,
        Date.parse(extendedTo),
      ]);
      const credential = await mutate(
        manager.queryClient,
        generateReservationQrMutationOptions({ ...manager.dependencies(), reservationId: stay.reservationId }),
        undefined,
      );
      const adoption = createAdoptGuestSession(guest);
      expect(
        (
          await adoption.adopt({
            accessToken: credential.accessToken,
            expiresAt: credential.expiresAt,
            accommodationId,
            reservationId: stay.reservationId,
          })
        ).type,
      ).toBe('GUEST');
      expect(manager.sessionStore.getState().credentialKind).toBe('human');
      // Guest requests require an Analytics process case; creation without one and reuse of a consumed case are rejected.
      await expect(
        mutate(guest.queryClient, createTaskMutationOptions(guest.dependencies()), {
          category: 'house-keeping',
          content: 'Missing process case',
        }),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 400 } });
      await expect(
        mutate(staff.queryClient, startServiceRequestCaseMutationOptions(staff.dependencies()), undefined),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 403 } });
      const cancelled = await mutate(guest.queryClient, createTaskMutationOptions(guest.dependencies()), {
        category: 'house-keeping',
        content: 'Cancel this live request',
        ...(await mutate(guest.queryClient, startServiceRequestCaseMutationOptions(guest.dependencies()), undefined)),
      });
      await expect(
        mutate(manager.queryClient, cancelTaskMutationOptions(manager.dependencies()), cancelled.id),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 403 } });
      expect(
        (await mutate(guest.queryClient, cancelTaskMutationOptions(guest.dependencies()), cancelled.id)).status,
      ).toBe('cancelled_by_guest');
      const usedCase = await mutate(
        guest.queryClient,
        startServiceRequestCaseMutationOptions(guest.dependencies()),
        undefined,
      );
      await mutate(guest.queryClient, createTaskMutationOptions(guest.dependencies()), {
        category: 'supplies',
        content: 'Process case once',
        ...usedCase,
      });
      await expect(
        mutate(guest.queryClient, createTaskMutationOptions(guest.dependencies()), {
          category: 'supplies',
          content: 'Process case twice',
          ...usedCase,
        }),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 409, code: 'TASK_PROCESS_CONFLICT' } });
      const task = await mutate(guest.queryClient, createTaskMutationOptions(guest.dependencies()), {
        category: 'house-keeping',
        content: 'Complete this live request',
        ...(await mutate(guest.queryClient, startServiceRequestCaseMutationOptions(guest.dependencies()), undefined)),
      });
      expect(
        unwrapApiResult(await createTaskApi(staff.client).list(accommodationId)).items.some(
          (item) => item.id === task.id,
        ),
      ).toBe(true);
      // Managers dispatch too (B11): they may reassign or release a held task.
      expect((await createTaskApi(manager.client).eligibleStaff(accommodationId, task.id)).ok).toBe(true);
      expect(
        unwrapApiResult(await createTaskApi(reception.client).eligibleStaff(accommodationId, task.id)).some(
          (item) => item.id === 'dev-housekeeper-a',
        ),
      ).toBe(true);
      // Reception dispatches an open request at once, inside the offer window (REQ-03, HotSOS-style): a separate
      // request, so the staff claim below still runs on an offered one.
      const dispatched = await mutate(guest.queryClient, createTaskMutationOptions(guest.dependencies()), {
        category: 'supplies',
        content: 'Dispatch this live request',
        ...(await mutate(guest.queryClient, startServiceRequestCaseMutationOptions(guest.dependencies()), undefined)),
      });
      expect(
        await mutate(reception.queryClient, assignTaskMutationOptions(reception.dependencies()), {
          id: dispatched.id,
          staffId: 'dev-housekeeper-a',
        }),
      ).toMatchObject({ status: 'force_assigned', ownerStaffId: 'dev-housekeeper-a' });
      // Once held, it is neither offered nor dispatched again.
      await expect(
        mutate(reception.queryClient, assignTaskMutationOptions(reception.dependencies()), {
          id: dispatched.id,
          staffId: 'dev-housekeeper-a',
        }),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 409 } });
      await expect(
        mutate(staff.queryClient, claimTaskMutationOptions(staff.dependencies()), dispatched.id),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 409 } });
      // The guest sees the request being handled, never who handles it (REQ-01).
      expect(unwrapApiResult(await createTaskApi(guest.client).detail(accommodationId, dispatched.id))).toMatchObject({
        status: 'force_assigned',
        ownerStaffId: null,
      });
      expect(
        (await mutate(staff.queryClient, claimTaskMutationOptions(staff.dependencies()), task.id)).ownerStaffId,
      ).toBe('dev-housekeeper-a');
      const file = pngFile();
      const attachment = await mutate(
        staff.queryClient,
        uploadTaskAttachmentMutationOptions({ ...staff.dependencies(), multipart: createBrowserMultipartPort() }),
        { id: task.id, purpose: 'evidence', file },
      );
      const binary = unwrapApiResult(
        await createTaskApi(staff.client).downloadAttachment(accommodationId, task.id, attachment.id),
      );
      expect(binary.size).toBe(file.size);
      expect((await mutate(staff.queryClient, completeTaskMutationOptions(staff.dependencies()), task.id)).status).toBe(
        'completed',
      );
      expect(unwrapApiResult(await createTaskApi(staff.client).attachments(accommodationId, task.id)).length).toBe(1);
      expect(
        unwrapApiResult(await createTaskApi(staff.client).activities(accommodationId, task.id)).items.length > 0,
      ).toBe(true);
      expect(unwrapApiResult(await createTaskApi(guest.client).detail(accommodationId, task.id)).status).toBe(
        'completed',
      );
      await adoption.leave();
    } finally {
      await guest.dispose();
      await staff.dispose();
      await manager.dispose();
      await reception.dispose();
      await external.dispose();
    }
  }, 30_000);

  it('channel metadata, text idempotency/edit, real multipart/download, SSE resync, voice control and push registry', async () => {
    const app = runtime();
    let stopStream: () => void = () => undefined;
    try {
      await app.login('manager');
      const channel = await createChannel(app.client, accommodationId, {
        name: 'Live integration channel',
        description: null,
        sortOrder: 1,
      });
      expect(
        (
          await updateChannel(app.client, accommodationId, channel.id, {
            name: 'Live updated channel',
            description: 'Live integration',
            sortOrder: 2,
          })
        ).sortOrder,
      ).toBe(2);
      const conversation = createConversationApi(app.client);
      expect((await conversation.list(accommodationId)).items.some((item) => item.id === channel.id)).toBe(true);
      expect((await conversation.detail(accommodationId, channel.id)).name).toBe('Live updated channel');
      const messages = createSendMessageActions(app.client, accommodationId, channel.id, createBrowserMultipartPort());
      const textInput = { clientMessageId: 'live-text-1', body: 'Live text' };
      const text = await messages.text(textInput);
      expect((await messages.text(textInput)).id).toBe(text.id);
      expect(
        (await editMessage(app.client, accommodationId, channel.id, text.id, { body: 'Live edited text' })).body,
      ).toBe('Live edited text');
      expect((await conversation.messages(accommodationId, channel.id)).some((item) => item.id === text.id)).toBe(true);
      const file = pngFile();
      const media = await messages.media({ clientMessageId: 'live-media-1', body: null, files: [file] });
      const attachment = media.attachments[0];
      if (!attachment) throw new Error('Expected persisted media attachment');
      expect((await conversation.downloadAttachment(accommodationId, channel.id, media.id, attachment.id)).size).toBe(
        file.size,
      );
      let events = 0;
      const subscription = createConversationSubscription({
        ...app.dependencies(),
        channelId: channel.id,
        client: createEventStreamClient({
          baseUrl: required('FE_HEADLESS_LIVE_URL'),
          getHeaders: () => ({ Authorization: `Bearer ${app.sessionStore.getState().session?.accessToken ?? ''}` }),
        }),
        maxReconnects: 0,
        onResync: () => {
          events++;
        },
      });
      stopStream = subscription.stop;
      const streaming = subscription.start();
      await new Promise((done) => setTimeout(done, 300));
      await messages.text({ clientMessageId: 'live-stream-1', body: 'Trigger resync' });
      for (let attempt = 0; attempt < 30 && events === 0; attempt++) await new Promise((done) => setTimeout(done, 100));
      expect(events > 0).toBe(true);
      subscription.stop();
      await streaming;
      const voice = createVoiceControlActions(app.client, accommodationId, channel.id);
      await voice.open();
      const participation = createVoiceParticipationActions(app.client, accommodationId, channel.id);
      const joined = await participation.join();
      expect(joined.accessToken.length > 0).toBe(true);
      expect((await participation.heartbeat(joined.session.id)).id).toBe(joined.session.id);
      await participation.leave(joined.session.id);
      await voice.close();
      expect((await createVoiceHistoryApi(app.client).history(accommodationId, channel.id)).length).toBe(1);
      const devices = createPushDeviceActions(app.client, accommodationId);
      expect(
        (await devices.register('live-disposable-device', 'fixture-native-token-not-a-real-provider-token')).active,
      ).toBe(true);
      expect(
        (await devices.register('live-disposable-device', 'fixture-rotated-native-token-not-real-provider-token'))
          .active,
      ).toBe(true);
      await devices.revoke('live-disposable-device');
      expect((await archiveChannel(app.client, accommodationId, channel.id)).active).toBe(false);
    } finally {
      stopStream();
      await app.dispose();
    }
  }, 30_000);

  it('explicit stop-work-shift closes duty and retains the authenticated session', async () => {
    const app = runtime();
    try {
      await app.login('housekeeper');
      const scope = app.dependencies();
      const stopped = await mutate(
        app.queryClient,
        stopWorkShiftMutationOptions({
          ...scope,
          getSessionScope: scope.getScope,
        }),
        undefined,
      );
      expect(stopped.endedAt !== null).toBe(true);
      expect(app.sessionStore.getState().session !== null).toBe(true);
      expect(unwrapApiResult(await createStaffApi(app.client).myWorkShift(accommodationId)).shift).toBeNull();
    } finally {
      await app.dispose();
    }
  }, 30_000);
});
