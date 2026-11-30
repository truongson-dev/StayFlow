import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  version: 35,
  appState: 'active',
  listeners: new Set<(state: string) => void>(),
  check: vi.fn(),
  request: vi.fn(),
  openSettings: vi.fn(),
}));
vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    get Version() {
      return native.version;
    },
  },
  Linking: { openSettings: native.openSettings },
  AppState: {
    get currentState() {
      return native.appState;
    },
    addEventListener(_event: string, listener: (state: string) => void) {
      native.listeners.add(listener);
      return { remove: () => native.listeners.delete(listener) };
    },
  },
  PermissionsAndroid: {
    check: native.check,
    request: native.request,
    PERMISSIONS: { RECORD_AUDIO: 'audio', POST_NOTIFICATIONS: 'notifications' },
    RESULTS: { GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again' },
  },
}));
vi.mock('../storage', () => ({
  createSecureStorage: () => {
    throw new Error('Tests hand the permissions their own storage');
  },
}));
import type { StoragePort, VoiceBackgroundAccessPort } from '@repo/shared/platform';
import { createAndroidVoicePermissions } from './permissions';

/** What the device keeps between uses: every adapter built on it, even after a restart, reads the same data. */
function deviceStorage(): StoragePort {
  const data = new Map<string, string>();
  return {
    get: async (key) => data.get(key) ?? null,
    set: async (key, value) => void data.set(key, value),
    remove: async (key) => void data.delete(key),
  };
}
let device = deviceStorage();
const create = (port: VoiceBackgroundAccessPort, storage = device) => createAndroidVoicePermissions(port, storage);

function backgroundAccess(allowed = true) {
  const state = { allowed };
  const port: VoiceBackgroundAccessPort = {
    getState: () => (state.allowed ? 'allowed' : 'required'),
    subscribe: () => () => undefined,
    check: vi.fn(async () => state.allowed),
    request: vi.fn(async () => undefined),
    dispose: vi.fn(),
  };
  return { port, state };
}
/** The system permissions that are currently granted. */
function granted(...names: string[]) {
  native.check.mockImplementation(async (name: string) => names.includes(name));
}
const change = (state: string) => {
  native.appState = state;
  [...native.listeners].forEach((listener) => listener(state));
};

beforeEach(() => {
  vi.resetAllMocks();
  native.version = 35;
  native.appState = 'active';
  native.listeners.clear();
  device = deviceStorage();
  granted('audio', 'notifications');
});
afterEach(() => vi.useRealTimers());

describe('which permissions an Android voice session needs', () => {
  it('lists the microphone, notifications and background access, each with its own status', async () => {
    granted('audio');
    const { port } = backgroundAccess(false);
    expect(await create(port).check()).toEqual([
      { permission: 'microphone', status: 'granted', required: true, asked: false },
      { permission: 'notifications', status: 'denied', required: false, asked: false },
      { permission: 'background', status: 'denied', required: true, asked: false },
    ]);
  });

  it('leaves notifications out below Android 13, where there is nothing to grant', async () => {
    native.version = 32;
    const { port } = backgroundAccess();
    expect(await create(port).check()).toEqual([
      { permission: 'microphone', status: 'granted', required: true, asked: false },
      { permission: 'background', status: 'granted', required: true, asked: false },
    ]);
    expect(native.check).not.toHaveBeenCalledWith('notifications');
  });

  it('requires the microphone and the background access, and only asks for notifications', async () => {
    const rows = await create(backgroundAccess().port).check();
    expect(rows.map(({ permission, required }) => [permission, required])).toEqual([
      ['microphone', true],
      ['notifications', false],
      ['background', true],
    ]);
  });

  it('reads the real state every time instead of remembering an earlier answer', async () => {
    const permissions = create(backgroundAccess().port);
    expect((await permissions.check())[0]).toEqual({
      permission: 'microphone',
      status: 'granted',
      required: true,
      asked: false,
    });
    granted();
    expect((await permissions.check())[0]).toEqual({
      permission: 'microphone',
      status: 'denied',
      required: true,
      asked: false,
    });
  });
});

describe('asking for one permission', () => {
  it('requests only that system permission and reports it granted', async () => {
    granted();
    native.request.mockResolvedValue('granted');
    expect(await create(backgroundAccess().port).request('microphone')).toBe('granted');
    expect(native.request).toHaveBeenCalledExactlyOnceWith('audio');
  });

  it('reports a plain refusal as denied, so it can be asked again', async () => {
    native.request.mockResolvedValue('denied');
    expect(await create(backgroundAccess().port).request('notifications')).toBe('denied');
  });

  it('reports "do not ask again" as blocked, and keeps reporting it until the permission is granted', async () => {
    granted();
    native.request.mockResolvedValue('never_ask_again');
    const permissions = create(backgroundAccess().port);
    expect(await permissions.request('microphone')).toBe('blocked');
    expect((await permissions.check())[0]).toEqual({
      permission: 'microphone',
      status: 'blocked',
      required: true,
      asked: true,
    });
    granted('audio');
    expect((await permissions.check())[0]).toEqual({
      permission: 'microphone',
      status: 'granted',
      required: true,
      asked: false,
    });
    granted();
    expect((await permissions.check())[0]).toEqual({
      permission: 'microphone',
      status: 'denied',
      required: true,
      asked: false,
    });
  });

  it('still reports a blocked permission through an adapter built afterwards, as for every new channel', async () => {
    granted('notifications');
    native.request.mockResolvedValue('never_ask_again');
    await create(backgroundAccess().port).request('microphone');
    const rebuilt = create(backgroundAccess().port);
    expect(await rebuilt.check()).toEqual([
      { permission: 'microphone', status: 'blocked', required: true, asked: true },
      { permission: 'notifications', status: 'granted', required: false, asked: false },
      { permission: 'background', status: 'granted', required: true, asked: false },
    ]);
  });

  it('still reports it in a restarted app, and blocks only the permission that was refused for good', async () => {
    granted('notifications');
    native.request.mockResolvedValue('never_ask_again');
    await create(backgroundAccess().port).request('microphone');
    // A restarted app has nothing but what the device kept.
    const restarted = create(backgroundAccess(false).port);
    expect(await restarted.check()).toEqual([
      { permission: 'microphone', status: 'blocked', required: true, asked: true },
      { permission: 'notifications', status: 'granted', required: false, asked: false },
      { permission: 'background', status: 'denied', required: true, asked: false },
    ]);
  });

  it('asks the system again for a permission that was only denied, whichever adapter asks', async () => {
    granted('notifications');
    native.request.mockResolvedValue('denied');
    await create(backgroundAccess().port).request('microphone');
    expect((await create(backgroundAccess().port).check())[0]).toEqual({
      permission: 'microphone',
      status: 'denied',
      required: true,
      asked: true,
    });
  });

  it('forgets a block the system itself lifted, as when it resets a permission to "ask every time"', async () => {
    granted();
    native.request.mockResolvedValueOnce('never_ask_again').mockResolvedValueOnce('denied');
    const permissions = create(backgroundAccess().port);
    expect(await permissions.request('microphone')).toBe('blocked');
    // The system asks again (the dialog is back), and the user only declines: nothing is blocked any more.
    expect(await permissions.request('microphone')).toBe('denied');
    expect((await permissions.check())[0]).toEqual({
      permission: 'microphone',
      status: 'denied',
      required: true,
      asked: true,
    });
  });

  it('keeps a block that the system confirms without showing anything', async () => {
    granted();
    native.request.mockResolvedValue('never_ask_again');
    const permissions = create(backgroundAccess().port);
    await permissions.request('microphone');
    expect(await permissions.request('microphone')).toBe('blocked');
    expect((await permissions.check())[0]?.status).toBe('blocked');
  });

  it('forgets a block once the user grants the permission in the settings', async () => {
    granted();
    native.request.mockResolvedValue('never_ask_again');
    await create(backgroundAccess().port).request('microphone');
    granted('audio');
    await create(backgroundAccess().port).check();
    granted();
    expect((await create(backgroundAccess().port).check())[0]).toEqual({
      permission: 'microphone',
      status: 'denied',
      required: true,
      asked: false,
    });
  });

  it('asks for the battery exemption through background access and reports what the system says', async () => {
    const { port, state } = backgroundAccess(false);
    const permissions = create(port);
    expect(await permissions.request('background')).toBe('denied');
    state.allowed = true;
    expect(await permissions.request('background')).toBe('granted');
    expect(port.request).toHaveBeenCalledTimes(2);
    expect(native.request).not.toHaveBeenCalled();
  });

  it('answers once the app is active again, as Android reports the answer before that', async () => {
    vi.useFakeTimers();
    native.request.mockImplementation(async () => {
      change('background');
      setTimeout(() => change('active'), 10);
      return 'granted';
    });
    let answered = false;
    const asking = create(backgroundAccess().port)
      .request('microphone')
      .then((status) => {
        answered = true;
        return status;
      });
    await vi.advanceTimersByTimeAsync(5);
    expect(answered).toBe(false);
    await vi.advanceTimersByTimeAsync(5);
    expect(await asking).toBe('granted');
    expect(native.listeners.size).toBe(0);
  });

  it('still answers when the app does not come back, leaving the join to fail as inactive', async () => {
    vi.useFakeTimers();
    native.request.mockImplementation(async () => {
      change('background');
      return 'granted';
    });
    const asking = create(backgroundAccess().port).request('microphone');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await asking).toBe('granted');
    expect(native.listeners.size).toBe(0);
  });
});

describe('an optional permission is asked once', () => {
  const notifications = async (permissions: ReturnType<typeof create>) =>
    (await permissions.check()).find((row) => row.permission === 'notifications');

  it('is not asked before, and remembers an answer that was not a grant, through every adapter built afterwards', async () => {
    granted('audio');
    native.request.mockResolvedValue('denied');
    expect((await notifications(create(backgroundAccess().port)))?.asked).toBe(false);
    await create(backgroundAccess().port).request('notifications');
    expect(await notifications(create(backgroundAccess().port))).toEqual({
      permission: 'notifications',
      status: 'denied',
      required: false,
      asked: true,
    });
  });

  it('remembers that the user skipped it', async () => {
    granted('audio');
    await create(backgroundAccess().port).skip('notifications');
    expect((await notifications(create(backgroundAccess().port)))?.asked).toBe(true);
    expect(native.request).not.toHaveBeenCalled();
  });

  it('asks once more after the permission was granted and taken away again', async () => {
    granted('audio');
    await create(backgroundAccess().port).skip('notifications');
    granted('audio', 'notifications');
    await create(backgroundAccess().port).check();
    granted('audio');
    expect((await notifications(create(backgroundAccess().port)))?.asked).toBe(false);
  });
});

describe('the app settings', () => {
  it('opens the system settings of the app', async () => {
    native.openSettings.mockResolvedValue(undefined);
    await create(backgroundAccess().port).openSettings();
    expect(native.openSettings).toHaveBeenCalledOnce();
  });

  it('tells subscribers when the app returns to the foreground, until they unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = create(backgroundAccess().port).subscribe(listener);
    change('background');
    expect(listener).not.toHaveBeenCalled();
    change('active');
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    change('background');
    change('active');
    expect(listener).toHaveBeenCalledOnce();
    expect(native.listeners.size).toBe(0);
  });
});
