import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { taskKeys } from '@repo/entities/task';
import { conversationKeys } from '@repo/entities/conversation';
import { serviceOrderKeys } from '@repo/entities/service-order';
import { canCloseGuestRequest, closeGuestRequestMutationOptions, type CloseGuestRequestInput } from './index';

const task = {
  id: 't1',
  accommodationId: 'h',
  roomId: 'room-1',
  reservationId: 'r1',
  category: 'supplies',
  content: 'Thêm đá',
  status: 'cancelled_by_reception',
  createdByStaffId: null,
  origin: 'manual',
  canClaim: false,
  ownerStaffId: 'maid',
  createdAt: '2026-10-06T00:00:00Z',
  updatedAt: '2026-10-06T01:00:00Z',
};

it('closes with a trimmed required reason in the query and refreshes the task, chat and orders', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(task));
  const queryClient = new QueryClient();
  queryClient.setQueryData(taskKeys.detail('s', 'h', 't1'), task);
  queryClient.setQueryData(conversationKeys.scope('s', 'h'), []);
  queryClient.setQueryData(serviceOrderKeys.scope('s', 'h'), []);
  const options = closeGuestRequestMutationOptions({
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'h',
  });
  const run = (input: CloseGuestRequestInput & { id: string }) =>
    queryClient.getMutationCache().build(queryClient, options).execute(input);
  await expect(run({ id: 't1', reason: '  ' })).rejects.toThrow();
  await expect(run({ id: 't1', reason: 'x'.repeat(501) })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  await expect(run({ id: 't1', reason: ' Hết đá ' })).resolves.toMatchObject({ status: 'cancelled_by_reception' });
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect([url, init.method, init.body ?? null]).toEqual([
    'https://test.invalid/api/task/accommodations/h/tasks/t1/close?reason=H%E1%BA%BFt+%C4%91%C3%A1',
    'POST',
    null,
  ]);
  for (const key of [
    taskKeys.detail('s', 'h', 't1'),
    conversationKeys.scope('s', 'h'),
    serviceOrderKeys.scope('s', 'h'),
  ])
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  queryClient.clear();
});

const reception = { type: 'STAFF', roleCodes: ['receptionist'], permissionCodes: ['task.task.assign'] };
const open = { ...task, status: 'claimed' as const };

it('lets a receptionist or manager with assignment rights close an open guest request, held or not', () => {
  expect(canCloseGuestRequest(reception, open)).toBe(true);
  expect(canCloseGuestRequest(reception, { ...open, status: 'broadcasted' })).toBe(true);
  expect(canCloseGuestRequest({ ...reception, roleCodes: ['manager'] }, open)).toBe(true);
  expect(canCloseGuestRequest({ ...reception, roleCodes: ['housekeeper'] }, open)).toBe(false);
  expect(canCloseGuestRequest({ ...reception, permissionCodes: [] }, open)).toBe(false);
  expect(canCloseGuestRequest({ ...reception, type: 'OWNER' }, open)).toBe(false);
  expect(canCloseGuestRequest(undefined, open)).toBe(false);
  expect(canCloseGuestRequest(reception, undefined)).toBe(false);
});

it.each([
  ['a desk task', { ...open, createdByStaffId: 'reception', reservationId: null }],
  ['a checkout inspection', { ...open, origin: 'checkout_inspection' }],
  ['a completed request', { ...open, status: 'completed' as const }],
  ['a cancelled request', { ...open, status: 'cancelled_by_guest' as const }],
])('keeps %s out of reach', (_, value) => {
  expect(canCloseGuestRequest(reception, value)).toBe(false);
});
