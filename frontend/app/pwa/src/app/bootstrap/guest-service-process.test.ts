import { beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { createProcessStepClient } from '@repo/features/record-process-step';
import type { StoragePort } from '@repo/shared/platform';
import type { Identity } from '@repo/entities/session';

// The page is called as a function with the real request workflow, process module and step client: only the network
// and the browser are faked, so what the guest does on a screen is followed to the request the backend receives.
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useCallback: (callback: unknown) => callback,
  useMemo: (create: () => unknown) => create(),
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: ({ mutationFn }: { mutationFn: (variables: unknown) => Promise<unknown> }) => ({
    mutateAsync: mutationFn,
    reset: vi.fn(),
  }),
}));
vi.mock('@repo/features/create-task', async (original) => ({
  ...(await original<object>()),
  createTaskMutationOptions: () => ({ mutationFn: async () => ({ id: 'task-1' }) }),
}));
vi.mock('@/pages/guest-service', () => ({ GuestServicePage: 'GuestServicePage' }));
vi.mock('@/shared/platform', () => ({ createMessageId: () => 'id', guestOrderStorage: {} }));
vi.mock('@/shared/lib', () => ({ describeRequestError: vi.fn() }));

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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const memoryStorage = (): StoragePort => {
  const data = new Map<string, string>();
  return {
    get: async (key) => data.get(key) ?? null,
    set: async (key, value) => void data.set(key, value),
    remove: async (key) => void data.delete(key),
  };
};

function setup() {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  let opened = 0;
  const fetcher: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    calls.push({
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {},
    });
    if (path.endsWith('/guest-service-requests'))
      return json({ processId: 'Process_GuestServiceRequest', processVersion: 2, caseId: `case-${++opened}` }, 201);
    return json({ applied: true });
  };
  const client = createHttpClient({ baseUrl: 'https://api.test', fetcher });
  const steps = createProcessStepClient({ client, storage: memoryStorage(), scope: 'guest-1' });
  const props = GuestService({
    operations: {
      identity: guest,
      steps,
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
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  /** What reached the backend: case openings and steps as `case LIFECYCLE element[>next]`. */
  const sent = () =>
    calls.map(({ path, body }) =>
      path.endsWith('/guest-service-requests')
        ? 'open'
        : `${path.split('/').at(-2)} ${String(body.lifecycle)} ${String(body.elementId).replace('Task_', '')}${
            body.next ? `>${String(body.next).replace('Task_', '')}` : ''
          }`,
    );
  return { props, settle, sent };
}

beforeEach(() => vi.clearAllMocks());

it('follows the request form to the backend: shown, first pick, back, shown again, pick, Gửi', async () => {
  const { props, settle, sent } = setup();
  props.requestProcess.shown();
  await settle();
  expect(sent()).toEqual(['open']);
  props.requestProcess.begun();
  props.requestProcess.begun();
  props.requestProcess.back();
  props.requestProcess.shown();
  props.requestProcess.begun();
  await settle();
  expect(sent()).toEqual([
    'open',
    'case-1 COMPLETE BeginRequest>TypeTextRequest',
    'case-1 START TypeTextRequest',
    'case-1 ATE_ABORT TypeTextRequest>BeginRequest',
    'case-1 START BeginRequest',
    'case-1 COMPLETE BeginRequest>TypeTextRequest',
    'case-1 START TypeTextRequest',
  ]);
  await props.submission.submit({ category: 'serving', content: 'Thêm khăn' }, []);
  props.requestProcess.back();
  await settle();
  // The task is created with the case; the server records "Gửi", so the guest sends nothing for it, nor for a back after.
  expect(sent()).toHaveLength(7);
});

it('opens a new case for the next form after a request was sent', async () => {
  const { props, settle, sent } = setup();
  props.requestProcess.shown();
  props.requestProcess.begun();
  await settle();
  await props.submission.submit({ category: 'serving', content: 'Thêm khăn' }, []);
  props.submission.reset();
  props.requestProcess.shown();
  props.requestProcess.begun();
  await settle();
  expect(sent()).toEqual([
    'open',
    'case-1 COMPLETE BeginRequest>TypeTextRequest',
    'case-1 START TypeTextRequest',
    'open',
    'case-2 COMPLETE BeginRequest>TypeTextRequest',
    'case-2 START TypeTextRequest',
  ]);
});

it('follows the minimart: shown, first item in the cart, order placed, shown again', async () => {
  const { props, settle, sent } = setup();
  const shop = props.minimart;
  shop.process.shown();
  shop.process.begun();
  shop.process.begun();
  await settle();
  expect(sent()).toEqual(['open', 'case-1 COMPLETE BeginRequest>TypeTextRequest', 'case-1 START TypeTextRequest']);
  shop.completeCase();
  shop.process.shown();
  shop.process.begun();
  await settle();
  expect(sent().slice(3)).toEqual([
    'open',
    'case-2 COMPLETE BeginRequest>TypeTextRequest',
    'case-2 START TypeTextRequest',
  ]);
});

it('keeps the form and the shop on cases of their own', async () => {
  const { props, settle, sent } = setup();
  props.requestProcess.shown();
  await settle();
  props.minimart.process.shown();
  props.minimart.process.begun();
  await settle();
  expect(sent()).toEqual([
    'open',
    'open',
    'case-2 COMPLETE BeginRequest>TypeTextRequest',
    'case-2 START TypeTextRequest',
  ]);
});
