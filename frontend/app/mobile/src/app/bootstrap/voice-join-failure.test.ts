import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVoiceParticipation } from '@repo/features/participate-voice-channel';
import { createHttpClient } from '@repo/shared/api';
import type { VoiceMediaPort } from '@repo/shared/platform';

// Only the keyboard hook of the lib slice needs the native runtime; the copy under test is `describeError`'s.
vi.mock('../../shared/lib/keyboard', () => ({ useKeyboardVisible: vi.fn() }));
vi.mock('../../shared/lib/app-state', () => ({
  isAppInBackground: vi.fn(),
  subscribeAppForeground: vi.fn(),
  useAppForeground: vi.fn(),
}));
import { describeError } from '../../shared/lib';

const connectFailed = {
  key: 'Chưa kết nối được âm thanh bộ đàm. Hãy thử lại hoặc đổi sang Wi-Fi/4G khác.',
};
const hang = () => new Promise<never>(() => undefined);

function join({ requestHangs, checkHangs }: { requestHangs?: boolean; checkHangs?: boolean }) {
  const media: VoiceMediaPort = {
    connect: vi.fn(async () => undefined),
    setTransmitting: vi.fn(async () => undefined),
    disconnect: vi.fn(async () => undefined),
    ...(checkHangs
      ? {
          permissions: {
            check: vi.fn(hang),
            request: vi.fn(async () => 'granted' as const),
            skip: vi.fn(async () => undefined),
            openSettings: vi.fn(async () => undefined),
            subscribe: vi.fn(() => () => undefined),
          },
        }
      : {}),
  };
  const fetcher = vi.fn<typeof fetch>(() => (requestHangs ? hang() : Promise.resolve(Response.json({}))));
  const voice = createVoiceParticipation({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    accommodationId: 'a',
    channelId: 'ch',
    media,
  });
  return voice;
}

afterEach(() => vi.useRealTimers());

describe('a voice join that stops before the media connect', () => {
  it.each([
    ['the join request never answers', { requestHangs: true }],
    ['the platform never answers the permission check', { checkHangs: true }],
  ])('tells the user it could not connect when %s', async (_, hold) => {
    vi.useFakeTimers();
    const voice = join(hold);
    const joining = voice.join().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(describeError(await joining)).toEqual(connectFailed);
  });

  it('tells the user the join failed, not the cleanup, when the server also misses the compensating leave', async () => {
    vi.useFakeTimers();
    const media: VoiceMediaPort = {
      connect: vi.fn(hang),
      setTransmitting: vi.fn(async () => undefined),
      disconnect: vi.fn(async () => undefined),
    };
    const answer = Response.json({
      session: {
        id: 's',
        channelId: 'ch',
        staffId: 'st',
        joinedAt: new Date().toISOString(),
        leftAt: null,
        lastSeenAt: new Date().toISOString(),
      },
      serverUrl: 'wss://voice.test',
      roomName: 'room',
      participantIdentity: 'st',
      accessToken: 'media',
      tokenExpiresAt: '2030-01-01T00:00:00Z',
      heartbeatIntervalSeconds: 10,
      leaseSeconds: 60,
    });
    const onError = vi.fn();
    const fetcher = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('/leave') ? new Response('', { status: 503 }) : answer.clone(),
    );
    const voice = createVoiceParticipation({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      accommodationId: 'a',
      channelId: 'ch',
      media,
      onError,
    });
    const joining = voice.join().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(describeError(await joining)).toEqual(connectFailed);
    expect(onError).toHaveBeenCalledOnce();
  });

  it('tells the user nothing when they left while the join request was pending', async () => {
    vi.useFakeTimers();
    const voice = join({ requestHangs: true });
    const joining = voice.join();
    await vi.advanceTimersByTimeAsync(1_000);
    await voice.leave();
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(joining).resolves.toBeUndefined();
  });
});
