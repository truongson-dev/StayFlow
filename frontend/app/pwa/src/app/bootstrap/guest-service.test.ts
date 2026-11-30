import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import type { Identity } from '@repo/entities/session';

vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useCallback: (callback: unknown) => callback,
  useMemo: (create: () => unknown) => create(),
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: () => ({}),
}));
vi.mock('@/pages/guest-service', () => ({ GuestServicePage: 'GuestServicePage' }));
vi.mock('@/shared/platform', () => ({ createMessageId: () => 'id', guestOrderStorage: {} }));
vi.mock('@/shared/lib', () => ({ describeRequestError: vi.fn() }));
vi.mock('./request-submission', () => ({ createRequestSubmission: () => ({}), requestSubmissionFailure: vi.fn() }));

import * as React from 'react';
vi.stubGlobal('React', React);
import { GuestService } from './guest-service';

const guest: Identity = {
  type: 'GUEST',
  id: 'stay',
  accommodationId: 'hotel',
  email: null,
  name: null,
  roleCodes: [],
  permissionCodes: [],
  accommodationName: 'Khách sạn Demo',
  roomCode: '304',
};
const steps = {
  openCase: vi.fn(async () => ({ caseId: 'case-1', created: true })),
  adoptCase: vi.fn(async () => undefined),
  step: vi.fn(async () => undefined),
  abandon: vi.fn(async () => undefined),
};
const page = (identity: Identity) => {
  const client = createHttpClient({ baseUrl: 'https://api.test' });
  return GuestService({
    operations: {
      identity,
      steps: steps as never,
      dependencies: {
        client,
        queryClient: new QueryClient(),
        sessionScope: 'guest-1',
        accommodationId: 'hotel',
        multipart: { build: vi.fn(async () => new FormData()) },
        getSessionScope: () => 'guest-1',
        getScope: () => 'guest-1',
      },
      subscribeChannel: vi.fn(),
      loadMessageAttachment: vi.fn(),
      downloadMessageAttachment: vi.fn(),
      dispose: vi.fn(),
    },
  }).props;
};

it('hands the page no minimart only for a hotel the verified identity says is on an external PMS', () => {
  expect(page({ ...guest, nativePms: true }).minimart).not.toBeNull();
  expect(page(guest).minimart).not.toBeNull();
  expect(page({ ...guest, nativePms: false }).minimart).toBeNull();
});

it("begins the stay's checkout case as the guest only when the confirmation dialog opens", async () => {
  const { onCheckoutConfirmShown } = page(guest);
  expect(steps.openCase).not.toHaveBeenCalled();
  onCheckoutConfirmShown();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(steps.openCase).toHaveBeenCalledWith({
    accommodationId: 'hotel',
    processId: 'Process_Checkout',
    subject: { type: 'BOOKING_ROOM', id: 'stay' },
  });
  expect(steps.step).toHaveBeenCalledWith('case-1', {
    processId: 'Process_Checkout',
    elementId: 'Task_GuestRequestPWA',
    lifecycle: 'START',
  });
});

it('ends the checkout case the confirmation opened when the guest dismisses it', async () => {
  const { onCheckoutConfirmShown, onCheckoutConfirmDismissed } = page(guest);
  onCheckoutConfirmShown();
  onCheckoutConfirmDismissed();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(steps.abandon).toHaveBeenCalledWith('case-1', { processId: 'Process_Checkout', reason: 'guest_cancelled' });
});
