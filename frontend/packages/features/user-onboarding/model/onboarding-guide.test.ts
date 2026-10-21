import { describe, expect, it, vi } from 'vitest';
import type { StoragePort } from '@repo/shared/platform';
import { createOnboardingGuide } from './onboarding-guide';
import {
  onboardingProgressKey,
  readOnboardingProgress,
  writeOnboardingProgress,
  clearOnboardingProgress,
} from './onboarding-progress';

const steps = [{ id: 'rooms' }, { id: 'payments' }, { id: 'help' }];
function memory() {
  const values = new Map<string, string>();
  const storage: StoragePort = {
    get: vi.fn(async (key) => values.get(key) ?? null),
    set: vi.fn(async (key, value) => {
      values.set(key, value);
    }),
    remove: vi.fn(async (key) => {
      values.delete(key);
    }),
  };
  return { storage, values };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('onboarding navigation and persisted pause', () => {
  it('offers welcome once and accepts only accessible integer chapter positions', async () => {
    const guide = createOnboardingGuide({ steps, isCurrent: () => true });
    await guide.offer(false);
    expect(guide.store.getState().position).toBe(-1);
    for (const position of [-1, 3, 1.5, Infinity, NaN]) guide.jump(position);
    expect(guide.store.getState().position).toBe(-1);
    guide.jump(1);
    expect(guide.store.getState().position).toBe(1);
    guide.next();
    guide.next();
    expect(guide.store.getState().position).toBe(2);
    guide.back();
    guide.back();
    guide.back();
    guide.back();
    expect(guide.store.getState().position).toBe(-1);
    guide.pause();
    await guide.offer(false);
    expect(guide.store.getState().position).toBeNull();
  });

  it('persists a stable step ID, resumes after remount and tolerates reordered chapters', async () => {
    const { storage, values } = memory();
    const progress = { storage, key: 'one' };
    const first = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await first.offer(false);
    first.jump(1);
    first.pause();
    expect(
      await readOnboardingProgress(
        progress,
        steps.map((step) => step.id),
      ),
    ).toEqual({ version: 1, stepId: 'payments', replaying: false });
    expect(values.get('one')).not.toContain('position');
    const second = createOnboardingGuide({ steps: [steps[1]!, steps[0]!, steps[2]!], progress, isCurrent: () => true });
    await second.offer(false);
    expect(second.store.getState()).toEqual({ position: null, replaying: false, resumePosition: 0 });
    second.resume();
    expect(second.store.getState().position).toBe(0);
    expect(second.finish()).toEqual({ replaying: false });
    expect(await readOnboardingProgress(progress, ['payments', 'rooms', 'help'])).toBeNull();
  });

  it('can pause welcome without marking a terminal preference or nagging on reload', async () => {
    const progress = { storage: memory().storage, key: 'welcome' };
    const first = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await first.offer(false);
    first.pause();
    await readOnboardingProgress(progress, ['rooms']);
    const second = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await second.offer(false);
    expect(second.store.getState()).toEqual({ position: null, replaying: false, resumePosition: -1 });
    second.resume();
    expect(second.store.getState().position).toBe(-1);
  });

  it('keeps replay provenance through pause and restore so it cannot decide the server preference', async () => {
    const progress = { storage: memory().storage, key: 'replay' };
    const first = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await first.offer(true);
    expect(first.store.getState().position).toBeNull();
    first.replay(1);
    first.pause();
    await readOnboardingProgress(progress, ['rooms', 'payments']);
    const second = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await second.offer(true);
    second.replay();
    expect(second.store.getState()).toEqual({ position: -1, replaying: true, resumePosition: 1 });
    second.resume();
    expect(second.finish()).toEqual({ replaying: true });
    expect(await readOnboardingProgress(progress, ['rooms', 'payments'])).toBeNull();
    second.replay(100);
    expect(second.store.getState()).toMatchObject({ position: -1, replaying: true });
  });

  it('opens the replay chooser without losing paused initial progress or its terminal-save provenance', async () => {
    const progress = { storage: memory().storage, key: 'chooser-resume' };
    const guide = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await guide.offer(false);
    guide.jump(1);
    guide.pause();
    guide.replay();
    expect(guide.store.getState()).toEqual({ position: -1, replaying: true, resumePosition: 1 });
    guide.pause();
    expect(await readOnboardingProgress(progress, ['rooms', 'payments'])).toMatchObject({
      stepId: 'payments',
      replaying: false,
    });
    guide.replay();
    guide.resume();
    expect(guide.store.getState()).toMatchObject({ position: 1, replaying: false });
    expect(guide.finish()).toEqual({ replaying: false });
  });

  it('preserves a last visited step when going back to the chooser, while selecting a replay chapter starts fresh', async () => {
    const guide = createOnboardingGuide({ steps, isCurrent: () => true });
    await guide.offer(false);
    guide.jump(0);
    guide.back();
    expect(guide.store.getState()).toEqual({ position: -1, replaying: false, resumePosition: 0 });
    guide.resume();
    guide.pause();
    guide.replay();
    guide.jump(2);
    expect(guide.store.getState()).toMatchObject({ position: 2, replaying: true });
    expect(guide.finish()).toEqual({ replaying: true });
  });

  it('forgets unfinished initial progress if another device already saved the terminal preference', async () => {
    const progress = { storage: memory().storage, key: 'completed-elsewhere' };
    await writeOnboardingProgress(progress, { version: 1, stepId: 'rooms', replaying: false });
    const guide = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await guide.offer(true);
    expect(guide.store.getState()).toEqual({ position: null, replaying: false, resumePosition: null });
    expect(await readOnboardingProgress(progress, ['rooms'])).toBeNull();
  });

  it('reconciles a late confirmed terminal preference after returning to an initial tour', async () => {
    const progress = { storage: memory().storage, key: 'late-seen' };
    const guide = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await guide.offer(false);
    guide.jump(0);
    await guide.offer(true);
    expect(guide.store.getState()).toEqual({ position: null, replaying: false, resumePosition: null });
    expect(await readOnboardingProgress(progress, ['rooms'])).toBeNull();
  });

  it('keeps an explicitly replaying tour open when terminal metadata is refreshed', async () => {
    const guide = createOnboardingGuide({ steps, isCurrent: () => true });
    await guide.offer(true);
    guide.replay(1);
    await guide.offer(true);
    expect(guide.store.getState()).toMatchObject({ position: 1, replaying: true });
  });

  it('resets safely if permission changes remove the active or paused chapter', async () => {
    const guide = createOnboardingGuide({ steps, isCurrent: () => true });
    await guide.offer(false);
    guide.jump(1);
    guide.setSteps([steps[0]!]);
    expect(guide.store.getState().position).toBe(-1);
    guide.jump(0);
    guide.pause();
    guide.setSteps([]);
    expect(guide.store.getState()).toMatchObject({ position: null, resumePosition: -1 });
    guide.resume();
    guide.next();
    expect(guide.store.getState().position).toBe(-1);
  });

  it('ignores a late restore after a replay action', async () => {
    const { storage } = memory();
    const loading = deferred<string | null>();
    vi.mocked(storage.get).mockReturnValueOnce(loading.promise);
    const guide = createOnboardingGuide({ steps, progress: { storage, key: 'late' }, isCurrent: () => true });
    const offered = guide.offer(false);
    guide.replay(2);
    loading.resolve(JSON.stringify({ version: 1, stepId: 'rooms', replaying: false }));
    await offered;
    expect(guide.store.getState()).toMatchObject({ position: 2, replaying: true });
  });

  it('ignores late reads and all actions after logout or account changes', async () => {
    const { storage } = memory();
    const loading = deferred<string | null>();
    vi.mocked(storage.get).mockReturnValueOnce(loading.promise);
    let current = true;
    const guide = createOnboardingGuide({ steps, progress: { storage, key: 'old' }, isCurrent: () => current });
    const offered = guide.offer(false);
    current = false;
    loading.resolve(null);
    await offered;
    guide.replay();
    guide.jump(0);
    guide.next();
    guide.back();
    guide.pause();
    guide.resume();
    expect(guide.finish()).toBeNull();
    expect(guide.store.getState()).toEqual({ position: null, replaying: false, resumePosition: null });
    expect(storage.set).not.toHaveBeenCalled();
    current = true;
    await guide.offer(false);
    expect(guide.store.getState().position).toBe(-1);
  });

  it('revalidates restored progress if access changes while storage is loading', async () => {
    const { storage } = memory();
    const loading = deferred<string | null>();
    vi.mocked(storage.get).mockReturnValueOnce(loading.promise);
    const progress = { storage, key: 'changed-access' };
    const guide = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    const offered = guide.offer(false);
    guide.setSteps([steps[0]!]);
    loading.resolve(JSON.stringify({ version: 1, stepId: 'payments', replaying: false }));
    await offered;
    expect(guide.store.getState()).toEqual({ position: -1, replaying: false, resumePosition: null });
    expect(await readOnboardingProgress(progress, ['rooms'])).toBeNull();
  });

  it('keeps an old account pending write and terminal cleanup isolated from the next account', async () => {
    const { storage, values } = memory();
    const pendingWrite = deferred<void>();
    vi.mocked(storage.set).mockImplementationOnce(async (key, value) => {
      await pendingWrite.promise;
      values.set(key, value);
    });
    const oldProgress = { storage, key: 'old-account' };
    const nextProgress = { storage, key: 'next-account' };
    let oldIsCurrent = true;
    const old = createOnboardingGuide({ steps, progress: oldProgress, isCurrent: () => oldIsCurrent });
    await old.offer(false);
    old.jump(0);
    old.finish();
    oldIsCurrent = false;
    const next = createOnboardingGuide({ steps, progress: nextProgress, isCurrent: () => true });
    await next.offer(false);
    next.jump(1);
    next.pause();
    pendingWrite.resolve();
    expect(await readOnboardingProgress(oldProgress, ['rooms', 'payments'])).toBeNull();
    expect(await readOnboardingProgress(nextProgress, ['rooms', 'payments'])).toMatchObject({ stepId: 'payments' });
    expect(next.store.getState()).toMatchObject({ position: null, resumePosition: 1 });
  });

  it('treats a mistakenly forwarded button event as welcome rather than a chapter', () => {
    const guide = createOnboardingGuide({ steps, isCurrent: () => true });
    guide.replay({ nativeEvent: {} } as unknown as number);
    expect(guide.store.getState()).toMatchObject({ position: -1, replaying: true });
  });

  it('serializes pending writes, terminal cleanup and a newer replay in user-action order', async () => {
    const { storage, values } = memory();
    const firstWrite = deferred<void>();
    vi.mocked(storage.set).mockImplementationOnce(async (key, value) => {
      await firstWrite.promise;
      values.set(key, value);
    });
    const progress = { storage, key: 'ordered' };
    const guide = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await guide.offer(false);
    guide.jump(0);
    guide.pause();
    guide.resume();
    guide.jump(1);
    guide.finish();
    guide.replay(2);
    guide.pause();
    firstWrite.resolve();
    expect(await readOnboardingProgress(progress, ['rooms', 'payments', 'help'])).toEqual({
      version: 1,
      stepId: 'help',
      replaying: true,
    });
  });

  it('never blocks operation when get, write or cleanup storage fails', async () => {
    const storage: StoragePort = {
      get: async () => {
        throw new Error('unavailable');
      },
      set: async () => {
        throw new Error('quota');
      },
      remove: async () => {
        throw new Error('unavailable');
      },
    };
    const progress = { storage, key: 'failed' };
    const guide = createOnboardingGuide({ steps, progress, isCurrent: () => true });
    await guide.offer(false);
    guide.jump(0);
    guide.pause();
    guide.resume();
    expect(guide.finish()).toEqual({ replaying: false });
    await expect(clearOnboardingProgress(progress)).resolves.toBeUndefined();
    expect(guide.store.getState().position).toBeNull();
  });
});

describe('onboarding storage contract', () => {
  it.each([
    '{',
    '{}',
    'null',
    '[]',
    '1',
    '{"version":2,"stepId":"rooms","replaying":false}',
    '{"version":1,"stepId":"removed","replaying":false}',
    '{"version":1,"stepId":0,"replaying":false}',
    '{"version":1,"stepId":"rooms"}',
    '{"version":1,"stepId":"","replaying":false}',
  ])('clears malformed or unavailable chapter record %s', async (raw) => {
    const { storage, values } = memory();
    values.set('invalid', raw);
    const guide = createOnboardingGuide({ steps, progress: { storage, key: 'invalid' }, isCurrent: () => true });
    await guide.offer(false);
    expect(guide.store.getState().position).toBe(-1);
    expect(values.has('invalid')).toBe(false);
  });

  it('isolates environment, platform, account type, account ID and tenant without delimiter or Unicode collisions', () => {
    const base = { type: 'STAFF', id: 'a', accommodationId: 'hotel' };
    const keys = [
      onboardingProgressKey('dev', 'CONSOLE', base),
      onboardingProgressKey('prod', 'CONSOLE', base),
      onboardingProgressKey('dev', 'EXTENSION', base),
      onboardingProgressKey('dev', 'MOBILE', base),
      onboardingProgressKey('dev', 'CONSOLE', { ...base, type: 'OWNER' }),
      onboardingProgressKey('dev', 'CONSOLE', { ...base, id: 'b' }),
      onboardingProgressKey('dev', 'CONSOLE', { ...base, accommodationId: 'other' }),
      onboardingProgressKey('dev', 'CONSOLE', { ...base, accommodationId: null }),
      onboardingProgressKey('dev:x', 'CONSOLE', { ...base, id: 'y' }),
      onboardingProgressKey('dev', 'CONSOLE', { ...base, id: 'x:y' }),
      onboardingProgressKey('dev', 'CONSOLE', { ...base, id: '😀' }),
      onboardingProgressKey('dev', 'CONSOLE', { ...base, id: '😁' }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(onboardingProgressKey('dev', 'CONSOLE', base)).toBe(keys[0]);
    expect(onboardingProgressKey('dev', 'CONSOLE', { type: 'STAFF', id: 'a' })).toBe(
      onboardingProgressKey('dev', 'CONSOLE', { type: 'STAFF', id: 'a', accommodationId: null }),
    );
  });
});
