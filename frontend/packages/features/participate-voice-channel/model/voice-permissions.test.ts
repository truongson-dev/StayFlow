import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import type {
  VoiceMediaPort,
  VoicePermission,
  VoicePermissionState,
  VoicePermissionStatus,
} from '@repo/shared/platform';
import { createVoiceParticipation } from './voice-participation';

const session = {
  id: 's',
  channelId: 'ch',
  staffId: 'staff',
  joinedAt: '2026-01-01T00:00:00Z',
  leftAt: null,
  lastSeenAt: '2026-01-01T00:00:00Z',
};

/** The system's answer for each permission; tests change it the way the user would in a dialog or in Settings. */
function fixture(initial: Partial<Record<VoicePermission, VoicePermissionStatus>> = {}) {
  const status: Record<VoicePermission, VoicePermissionStatus> = {
    microphone: 'granted',
    notifications: 'granted',
    background: 'granted',
    ...initial,
  };
  const calls: string[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    calls.push(url);
    const current = { ...session, lastSeenAt: new Date(Date.now()).toISOString() };
    return Response.json(
      url.endsWith('/sessions')
        ? {
            session: current,
            serverUrl: 'wss://voice.example',
            roomName: 'room',
            participantIdentity: 'staff',
            accessToken: 'secret',
            tokenExpiresAt: new Date(Date.now() + 120_000).toISOString(),
            heartbeatIntervalSeconds: 20,
            leaseSeconds: 60,
          }
        : current,
    );
  });
  const listeners = new Set<() => void>();
  const answers: Partial<Record<VoicePermission, VoicePermissionStatus>> = {};
  /** Like the device does: the permissions the user was already asked about, or chose to skip. */
  const asked: Partial<Record<VoicePermission, boolean>> = {};
  const required: Record<VoicePermission, boolean> = { microphone: true, notifications: false, background: true };
  const permissions = {
    check: vi.fn(async (): Promise<readonly VoicePermissionState[]> =>
      (['microphone', 'notifications', 'background'] as const).map((permission) => ({
        permission,
        status: status[permission],
        required: required[permission],
        asked: asked[permission] ?? false,
      })),
    ),
    request: vi.fn(async (permission: VoicePermission) => {
      status[permission] = answers[permission] ?? 'granted';
      if (status[permission] !== 'granted') asked[permission] = true;
      return status[permission];
    }),
    skip: vi.fn(async (permission: VoicePermission) => {
      asked[permission] = true;
    }),
    openSettings: vi.fn(async () => undefined),
    subscribe: vi.fn((listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  };
  const media: VoiceMediaPort = {
    permissions,
    connect: vi.fn(async () => undefined),
    setTransmitting: vi.fn(async () => undefined),
    disconnect: vi.fn(async () => undefined),
  };
  const onError = vi.fn();
  const voice = createVoiceParticipation({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    accommodationId: 'a',
    channelId: 'ch',
    media,
    onError,
  });
  return {
    voice,
    media,
    onError,
    permissions,
    calls,
    status,
    answers,
    asked,
    /** The user returns from the system settings. */
    foreground: () => listeners.forEach((listener) => listener()),
  };
}
const joined = (calls: string[]) => calls.some((url) => url.endsWith('/sessions'));
afterEach(() => vi.useRealTimers());

describe('permissions are resolved before the join starts', () => {
  it('joins straight away when everything is granted', async () => {
    const { voice, media } = fixture();
    await voice.join();
    expect(voice.store.getState().phase).toBe('connected');
    expect(media.connect).toHaveBeenCalledOnce();
    await voice.leave();
  });

  it('waits for a missing microphone and neither creates a session nor connects', async () => {
    const { voice, media, calls, permissions } = fixture({ microphone: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    expect(voice.permissions.getState().rows).toEqual([
      { permission: 'microphone', status: 'denied', required: true, asked: false },
      { permission: 'notifications', status: 'granted', required: false, asked: false },
      { permission: 'background', status: 'granted', required: true, asked: false },
    ]);
    expect(joined(calls)).toBe(false);
    expect(media.connect).not.toHaveBeenCalled();
    expect(permissions.request).not.toHaveBeenCalled();
    await voice.leave();
    await joining;
  });

  it('joins by itself once the missing permission is granted', async () => {
    const { voice, media, permissions } = fixture({ microphone: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.requestPermission('microphone');
    await joining;
    expect(permissions.request).toHaveBeenCalledExactlyOnceWith('microphone');
    expect(voice.store.getState().phase).toBe('connected');
    expect(media.connect).toHaveBeenCalledOnce();
    await voice.leave();
  });

  it('keeps asking while a permission stays denied, one tap per row', async () => {
    const { voice, answers, permissions, calls } = fixture({ microphone: 'denied', background: 'denied' });
    answers.microphone = 'denied';
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.requestPermission('microphone');
    expect(voice.store.getState().phase).toBe('permission');
    expect(permissions.request).toHaveBeenCalledTimes(1);
    answers.microphone = 'granted';
    await voice.requestPermission('microphone');
    await voice.requestPermission('background');
    await joining;
    expect(permissions.request.mock.calls.map(([permission]) => permission)).toEqual([
      'microphone',
      'microphone',
      'background',
    ]);
    expect(joined(calls)).toBe(true);
    await voice.leave();
  });

  it('sends a permission the system will not ask for again to the app settings, after the system confirmed it', async () => {
    const { voice, permissions, status, answers, foreground } = fixture({ microphone: 'blocked' });
    answers.microphone = 'blocked';
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.requestPermission('microphone');
    expect(permissions.request).toHaveBeenCalledExactlyOnceWith('microphone');
    expect(permissions.openSettings).toHaveBeenCalledOnce();
    expect(permissions.request.mock.invocationCallOrder[0]).toBeLessThan(
      permissions.openSettings.mock.invocationCallOrder[0]!,
    );
    expect(voice.store.getState().phase).toBe('permission');
    status.microphone = 'granted';
    foreground();
    await joining;
    expect(voice.store.getState().phase).toBe('connected');
    await voice.leave();
  });

  it('asks the system first for a block it may have lifted, and joins when it is granted', async () => {
    // The system reset the permission ("ask every time", auto-revoke): the written-down block is out of date.
    const { voice, permissions, media } = fixture({ microphone: 'blocked' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.requestPermission('microphone');
    await joining;
    expect(permissions.openSettings).not.toHaveBeenCalled();
    expect(voice.store.getState().phase).toBe('connected');
    expect(media.connect).toHaveBeenCalledOnce();
    await voice.leave();
  });

  it('keeps the sheet askable, not on the settings, when the system asked again and the user only declined', async () => {
    const { voice, permissions, answers } = fixture({ microphone: 'blocked' });
    answers.microphone = 'denied';
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.requestPermission('microphone');
    expect(permissions.openSettings).not.toHaveBeenCalled();
    expect(voice.store.getState().phase).toBe('permission');
    await vi.waitFor(() => expect(voice.permissions.getState().rows[0]?.status).toBe('denied'));
    await voice.leave();
    await joining;
  });

  it('checks again on every join, not only the first', async () => {
    const { voice, permissions, status } = fixture();
    await voice.join();
    await voice.leave();
    expect(permissions.check).toHaveBeenCalledTimes(1);
    status.microphone = 'denied';
    const second = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    expect(permissions.check).toHaveBeenCalledTimes(2);
    await voice.leave();
    await second;
  });

  it('leaving while the sheet is open ends the wait without a session or a backend call', async () => {
    const { voice, calls, media } = fixture({ microphone: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.leave();
    await joining;
    expect(voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
    expect(calls).toEqual([]);
    expect(media.connect).not.toHaveBeenCalled();
  });

  it('cancelling the question ends the wait, and granting afterwards joins nothing', async () => {
    const { voice, calls, media, status, foreground } = fixture({ microphone: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    voice.cancelPermissions();
    await joining;
    await vi.waitFor(() =>
      expect(voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false }),
    );
    // The user later grants the permission in the settings and comes back: nobody is waiting for it any more.
    status.microphone = 'granted';
    foreground();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(voice.store.getState().phase).toBe('idle');
    expect(calls).toEqual([]);
    expect(media.connect).not.toHaveBeenCalled();
  });

  it('cancels only a question that is open, never a join or a live session', async () => {
    const { voice } = fixture();
    voice.cancelPermissions();
    expect(voice.store.getState().phase).toBe('idle');
    await voice.join();
    voice.cancelPermissions();
    expect(voice.store.getState().phase).toBe('connected');
    await voice.leave();
  });

  it('reports a cancel that could not be cleaned up', async () => {
    const { voice, media, onError } = fixture({ microphone: 'denied' });
    vi.mocked(media.disconnect).mockRejectedValue(new Error('no transport'));
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    voice.cancelPermissions();
    await joining;
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
  });

  it('ignores a permission request when no sheet is open', async () => {
    const { voice, permissions } = fixture();
    await voice.requestPermission('microphone');
    expect(permissions.request).not.toHaveBeenCalled();
    expect(permissions.openSettings).not.toHaveBeenCalled();
  });

  it('ignores a request for a permission that is already granted', async () => {
    const { voice, permissions } = fixture({ microphone: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.requestPermission('notifications');
    expect(permissions.request).not.toHaveBeenCalled();
    await voice.leave();
    await joining;
  });
});

describe('only the required permissions hold the join', () => {
  it('joins with notifications denied and already asked about', async () => {
    const { voice, media, permissions, asked } = fixture({ notifications: 'denied' });
    asked.notifications = true;
    await voice.join();
    expect(voice.store.getState().phase).toBe('connected');
    expect(media.connect).toHaveBeenCalledOnce();
    expect(permissions.request).not.toHaveBeenCalled();
    await voice.leave();
  });

  it('joins with notifications blocked, however often it joins', async () => {
    const { voice, media } = fixture({ notifications: 'blocked' });
    await voice.join();
    await voice.leave();
    await voice.join();
    expect(media.connect).toHaveBeenCalledTimes(2);
    expect(voice.store.getState().phase).toBe('connected');
    await voice.leave();
  });

  it('asks an optional permission once: the sheet opens for it, and declining lets the join go on', async () => {
    const { voice, media, permissions, answers } = fixture({ notifications: 'denied' });
    answers.notifications = 'denied';
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    expect(media.connect).not.toHaveBeenCalled();
    await voice.requestPermission('notifications');
    await joining;
    expect(voice.store.getState().phase).toBe('connected');
    expect(permissions.request).toHaveBeenCalledOnce();
    await voice.leave();
    // The next join does not ask again, not even through a new resource: the device remembers the answer.
    await voice.join();
    expect(voice.store.getState().phase).toBe('connected');
    expect(permissions.request).toHaveBeenCalledOnce();
    await voice.leave();
  });

  it('lets the user skip an optional permission, which is not asked again either', async () => {
    const { voice, permissions, media } = fixture({ notifications: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.skipPermission('notifications');
    await joining;
    expect(permissions.skip).toHaveBeenCalledExactlyOnceWith('notifications');
    expect(permissions.request).not.toHaveBeenCalled();
    expect(media.connect).toHaveBeenCalledOnce();
    await voice.leave();
    await voice.join();
    expect(voice.store.getState().phase).toBe('connected');
    await voice.leave();
  });

  it('never lets a required permission be skipped', async () => {
    const { voice, permissions } = fixture({ microphone: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.skipPermission('microphone');
    expect(permissions.skip).not.toHaveBeenCalled();
    expect(voice.store.getState().phase).toBe('permission');
    await voice.leave();
    await joining;
  });

  it('ignores a skip when no sheet is open or the permission is granted', async () => {
    const { voice, permissions } = fixture({ microphone: 'denied' });
    await voice.skipPermission('notifications');
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await voice.skipPermission('notifications');
    expect(permissions.skip).not.toHaveBeenCalled();
    await voice.leave();
    await joining;
  });

  it('shows the optional row beside a missing required one, and a required one still holds after it was answered', async () => {
    const { voice, asked, permissions } = fixture({ microphone: 'denied', notifications: 'denied' });
    asked.notifications = true;
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    expect(voice.permissions.getState().rows.map((row) => [row.permission, row.status])).toEqual([
      ['microphone', 'denied'],
      ['notifications', 'denied'],
      ['background', 'granted'],
    ]);
    await voice.requestPermission('microphone');
    await joining;
    expect(permissions.request).toHaveBeenCalledExactlyOnceWith('microphone');
    expect(voice.store.getState().phase).toBe('connected');
    await voice.leave();
  });

  it('keeps holding for the background access, which is required, even when everything else is granted', async () => {
    const { voice, media } = fixture({ background: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    expect(media.connect).not.toHaveBeenCalled();
    await voice.leave();
    await joining;
  });
});

describe('a check that never answers', () => {
  it('ends the join with an error instead of spinning, and a retry starts over', async () => {
    vi.useFakeTimers();
    const { voice, permissions, calls } = fixture();
    permissions.check.mockImplementationOnce(() => new Promise(() => undefined));
    const joining = voice.join();
    const failed = expect(joining).rejects.toMatchObject({ name: 'VoiceMediaError', failure: 'CONNECT_TIMEOUT' });
    await vi.advanceTimersByTimeAsync(3_000);
    await failed;
    expect(voice.store.getState()).toEqual({ phase: 'idle', transmitting: false, ended: false });
    expect(calls).toEqual([]);
    await voice.join();
    expect(voice.store.getState().phase).toBe('connected');
    await voice.leave();
  });

  it('does not run out while the user is answering a question: the deadline is for the check only', async () => {
    vi.useFakeTimers();
    const { voice } = fixture({ microphone: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(voice.store.getState().phase).toBe('permission');
    await voice.leave();
    await joining;
  });
});

describe('the join budget starts only after the permissions', () => {
  it('lets the user answer a prompt for longer than the 15s connect budget', async () => {
    vi.useFakeTimers();
    const { voice, media, calls, permissions } = fixture({ microphone: 'denied' });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(voice.store.getState().phase).toBe('permission');
    expect(joined(calls)).toBe(false);
    await voice.requestPermission('microphone');
    await joining;
    expect(voice.store.getState().phase).toBe('connected');
    expect(media.connect).toHaveBeenCalledOnce();
    expect(calls.some((url) => url.includes('/leave'))).toBe(false);
    expect(permissions.check).toHaveBeenCalledTimes(2);
    await voice.leave();
  });

  it('connects only after the last permission was granted', async () => {
    const { voice, media, permissions } = fixture({ microphone: 'denied' });
    const order: string[] = [];
    permissions.request.mockImplementation(async (permission) => {
      order.push(`request:${permission}`);
      return 'granted';
    });
    vi.mocked(media.connect).mockImplementation(async () => {
      order.push('connect');
    });
    const joining = voice.join();
    await vi.waitFor(() => expect(voice.store.getState().phase).toBe('permission'));
    permissions.check.mockImplementation(async () => [
      { permission: 'microphone', status: 'granted', required: true, asked: false },
      { permission: 'notifications', status: 'granted', required: false, asked: false },
      { permission: 'background', status: 'granted', required: true, asked: false },
    ]);
    await voice.requestPermission('microphone');
    await joining;
    expect(order).toEqual(['request:microphone', 'connect']);
    await voice.leave();
  });
});

describe('platforms without runtime permissions', () => {
  it('join as before when the media has no permissions port', async () => {
    const { voice, media } = fixture();
    delete (media as { permissions?: unknown }).permissions;
    await voice.join();
    expect(voice.store.getState().phase).toBe('connected');
    await voice.leave();
  });
});
