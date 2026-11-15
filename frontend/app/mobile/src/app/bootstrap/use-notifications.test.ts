import { ApiRequestError } from '@repo/shared/api';
import { describeError } from '../../shared/lib';
import { beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({
  onError: undefined as undefined | ((error: unknown) => void),
  effects: [] as (() => void | (() => void))[],
  listeners: [] as ((state: string) => void)[],
  start: vi.fn(async () => undefined),
  stop: vi.fn(),
  subscribe: vi.fn(),
}));
vi.mock('react', () => ({
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [value, vi.fn()],
  useEffect: (effect: () => void | (() => void)) => f.effects.push(effect),
}));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_: string, callback: (state: string) => void) => {
      f.listeners.push(callback);
      return { remove: vi.fn() };
    },
  },
}));
vi.mock('expo/fetch', () => ({ fetch: vi.fn() }));
vi.mock('@repo/shared/api', async (original) => ({ ...(await original<object>()), createEventStreamClient: vi.fn() }));
vi.mock('@repo/entities/notification', () => ({
  createNotificationSubscription: (options: { onError: (error: unknown) => void }) => {
    f.onError = options.onError;
    return { start: f.start, stop: f.stop };
  },
  notificationKeys: { scope: (scope: string, hotel: string) => ['notification', scope, hotel] },
}));
vi.mock('../../shared/platform', () => ({
  isPushConfigured: () => false,
  subscribeAppLanguage: () => vi.fn(),
  subscribeNativeNotifications: f.subscribe.mockReturnValue(() => undefined),
}));
vi.mock('../../shared/lib', () => ({ describeError: vi.fn() }));
import { useNotifications } from './use-notifications';
beforeEach(() => {
  f.effects = [];
  f.listeners = [];
  vi.clearAllMocks();
});
function mount(enabled: boolean, writesEnabled = enabled, registerFailure?: unknown) {
  let admitted = enabled;
  const invalidateQueries = vi.fn(async () => undefined);
  const register = vi.fn(async () => {
    if (registerFailure) throw registerFailure;
  });
  const reportError = vi.fn();
  const rejectDuty = vi.fn();
  const push = vi.fn<
    (
      id: string,
      canRegister: () => boolean,
    ) => {
      register: typeof register;
      revoke: () => Promise<void>;
    }
  >(() => ({
    register,
    revoke: vi.fn(async () => undefined),
  }));
  const runtime = {
    getSessionScope: () => 'scope',
    isTransitioning: false,
    resources: { generation: 1, cleaning: false, register: () => vi.fn() },
    queryClient: { invalidateQueries },
    communication: { push },
    reportError,
  };
  useNotifications({
    runtime: runtime as unknown as Parameters<typeof useNotifications>[0]['runtime'],
    scope: 'scope',
    accommodationId: 'hotel',
    recipientId: 'staff',
    baseUrl: 'https://test.invalid',
    enabled,
    writesEnabled,
    onDutyRejected: rejectDuty,
    isWorkspaceReady: () => admitted,
    onOpen: vi.fn(),
  });
  const cleanups = f.effects.map((effect) => effect());
  return {
    invalidateQueries,
    register,
    push,
    rejectDuty,
    reportError,
    close: () => {
      admitted = false;
    },
    cleanup: () => cleanups.forEach((cleanup) => cleanup?.()),
  };
}
it('does not start inbox streams or push registration before entering a shift', () => {
  const app = mount(false);
  expect(f.start).not.toHaveBeenCalled();
  expect(app.register).not.toHaveBeenCalled();
  app.cleanup();
});
it('does not restart streams or refetch inbox on resume before React applies the closed gate', () => {
  const app = mount(true);
  expect(f.start).toHaveBeenCalledOnce();
  app.close();
  f.start.mockClear();
  for (const listener of f.listeners) listener('active');
  expect(f.start).not.toHaveBeenCalled();
  expect(app.invalidateQueries).not.toHaveBeenCalled();
  app.cleanup();
});

it.each(['WORK_SHIFT_REQUIRED', 'NOTIFICATION_FORBIDDEN'])(
  'handles stream refusal %s without conflating permission and duty',
  (code) => {
    const app = mount(true);
    const error = new ApiRequestError({ kind: 'http', status: 403, code, message: 'Denied' });
    f.onError!(error);
    if (code === 'WORK_SHIFT_REQUIRED') {
      expect(app.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['staff', 'scope', 'hotel', 'my-work-shift'] });
      expect(describeError).not.toHaveBeenCalled();
      expect(app.rejectDuty).toHaveBeenCalledOnce();
    } else {
      expect(app.invalidateQueries).not.toHaveBeenCalled();
      expect(app.rejectDuty).not.toHaveBeenCalled();
      expect(describeError).toHaveBeenCalledWith(error);
    }
    app.cleanup();
  },
);

it('keeps the established inbox stream during duty rechecking but holds push registration writes', () => {
  const app = mount(true, false);
  expect(f.start).toHaveBeenCalledOnce();
  expect(app.register).not.toHaveBeenCalled();
  f.start.mockClear();
  for (const listener of f.listeners) listener('active');
  expect(f.start).toHaveBeenCalledOnce();
  app.cleanup();
});

it('passes live write admission to the token subscription, including before effects apply a closed gate', () => {
  const app = mount(true);
  const canRegister = app.push.mock.calls[0]?.[1];
  expect(canRegister?.()).toBe(true);
  app.close();
  expect(canRegister?.()).toBe(false);
  app.cleanup();
  const checking = mount(true, false);
  expect(checking.push.mock.calls[0]?.[1]()).toBe(false);
  checking.cleanup();
});

it.each(['SUBSCRIPTION_REQUIRED', 'SUBSCRIPTION_EXPIRED'])(
  'answers a %s stream refusal by asking for access again, not by reporting an error',
  (code) => {
    const app = mount(true);
    f.onError!(new ApiRequestError({ kind: 'http', status: 403, code, message: 'Denied' }));
    expect(app.invalidateQueries).toHaveBeenCalledOnce();
    expect(app.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['access', 'scope', 'hotel', 'me'] });
    expect(describeError).not.toHaveBeenCalled();
    expect(app.rejectDuty).not.toHaveBeenCalled();
    app.cleanup();
  },
);

it('answers a plan refusal of the push registration by asking for access again, not by reporting an error', async () => {
  const refusal = new ApiRequestError({ kind: 'http', status: 403, code: 'SUBSCRIPTION_EXPIRED', message: 'Denied' });
  const app = mount(true, true, refusal);
  await vi.waitFor(() =>
    expect(app.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['access', 'scope', 'hotel', 'me'] }),
  );
  expect(app.reportError).not.toHaveBeenCalled();
  app.cleanup();
});
