import { expect, it, vi } from 'vitest';
/** Just enough of React's hook runtime to render the hook again: state, refs and effects keep their slot. */
const hooks = vi.hoisted(() => ({
  slots: [] as { value?: unknown; deps?: readonly unknown[]; cleanup?: unknown; ran?: boolean }[],
  index: 0,
  queued: [] as (() => void)[],
}));
vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const slot = (hooks.slots[hooks.index] ??= { value: { current: initial } });
    hooks.index += 1;
    return slot.value;
  },
  useState: (initial: unknown) => {
    const slot = (hooks.slots[hooks.index] ??= { value: initial });
    hooks.index += 1;
    return [
      slot.value,
      (next: unknown) => {
        slot.value = typeof next === 'function' ? (next as (previous: unknown) => unknown)(slot.value) : next;
      },
    ];
  },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => unknown, deps?: readonly unknown[]) => {
    const slot = (hooks.slots[hooks.index] ??= {});
    hooks.index += 1;
    if (slot.ran && deps && slot.deps?.every((dependency, i) => Object.is(dependency, deps[i]))) return;
    hooks.queued.push(() => {
      if (typeof slot.cleanup === 'function') slot.cleanup();
      slot.cleanup = effect();
      slot.deps = deps;
      slot.ran = true;
    });
  },
}));
import { useCommunication } from './use-communication';
type Arguments = Parameters<typeof useCommunication>;
function setup(
  enabled = true,
  verifyAccess?: () => Promise<void>,
  isAdmissionCurrent?: () => boolean,
  onScreen?: Arguments[5],
) {
  let release!: () => void;
  const first = {
    startStream: vi.fn(),
    voice: { mediaDisconnected: vi.fn(async () => undefined) },
    dispose: vi.fn(
      () =>
        new Promise<void>((done) => {
          release = done;
        }),
    ),
  };
  const second = { startStream: vi.fn(), dispose: vi.fn(async () => undefined) };
  const create = vi.fn().mockReturnValueOnce(first).mockReturnValue(second);
  const forgetLeave = vi.fn();
  const runtime = {
    getSessionScope: () => 'scope',
    resources: { generation: 1 },
    communication: { channel: create, forgetLeave },
    reportError: vi.fn(),
  };
  /** One render of the hook with these arguments, followed by the effects React would run after it. */
  const render = (
    arguments_: {
      enabled?: boolean;
      onScreen?: Arguments[5];
      scope?: string;
      accommodationId?: string;
      voiceOnDuty?: boolean;
    } = {},
  ) => {
    hooks.index = 0;
    hooks.queued = [];
    const result = useCommunication(
      runtime as unknown as Arguments[0],
      arguments_.scope ?? 'scope',
      arguments_.enabled ?? enabled,
      verifyAccess,
      isAdmissionCurrent,
      'onScreen' in arguments_ ? arguments_.onScreen : onScreen,
      { accommodationId: arguments_.accommodationId ?? 'hotel', voiceOnDuty: arguments_.voiceOnDuty ?? true },
    );
    hooks.queued.forEach((run) => run());
    return result;
  };
  hooks.slots = [];
  const communication = render();
  const channel = { id: 'one', accommodationId: 'hotel', taskId: null, name: 'One' } as Parameters<
    typeof communication.open
  >[0];
  return { communication, render, runtime, channel, create, forgetLeave, first, second, release: () => release() };
}
it('cancels channel setup after Back while the previous voice connection is still closing', async () => {
  const f = setup();
  await f.communication.open(f.channel);
  const controller = new AbortController();
  const next = f.communication.open({ ...f.channel, id: 'two' }, controller.signal);
  controller.abort();
  f.release();
  await expect(next).rejects.toThrow();
  expect(f.create).toHaveBeenCalledOnce();
  expect(f.second.startStream).not.toHaveBeenCalled();
});
it('still closes the previous connection before starting the replacement', async () => {
  const f = setup();
  await f.communication.open(f.channel);
  const next = f.communication.open({ ...f.channel, id: 'two' });
  expect(f.create).toHaveBeenCalledOnce();
  f.release();
  await next;
  expect(f.create).toHaveBeenCalledTimes(2);
  expect(f.second.startStream).toHaveBeenCalledOnce();
});

it('does not open chat or voice resources while the work-shift gate is closed', async () => {
  const f = setup(false);
  await expect(f.communication.open(f.channel)).rejects.toThrow('Communication is unavailable');
  expect(f.create).not.toHaveBeenCalled();
  expect(f.first.startStream).not.toHaveBeenCalled();
  expect(f.communication.internal).toBeNull();
  expect(f.communication.task).toBeNull();
  expect(f.communication.busy).toBe(false);
});

it('keeps checkout chat separate from internal voice and closes it as a private stream', async () => {
  const f = setup();
  await f.communication.open(f.channel);
  await f.communication.open({ ...f.channel, id: 'checkout', checkoutReservationId: 'reservation' });
  expect(f.create).toHaveBeenCalledTimes(2);
  expect(f.first.dispose).not.toHaveBeenCalled();
  expect(f.second.startStream).toHaveBeenCalledOnce();
  await f.communication.closeTask();
  expect(f.second.dispose).toHaveBeenCalledOnce();
  expect(f.first.dispose).not.toHaveBeenCalled();
});

it('does not create a channel when live duty verification rejects a cached admission', async () => {
  const verify = vi.fn().mockRejectedValue(new Error('Shift ended'));
  const f = setup(true, verify);
  await expect(f.communication.open(f.channel)).rejects.toThrow('Shift ended');
  expect(verify).toHaveBeenCalledOnce();
  expect(f.create).not.toHaveBeenCalled();
});
it('waits for live duty verification and respects cancellation before opening chat', async () => {
  let release!: () => void;
  const f = setup(
    true,
    () =>
      new Promise<void>((done) => {
        release = done;
      }),
  );
  const controller = new AbortController();
  const opening = f.communication.open(f.channel, controller.signal);
  expect(f.create).not.toHaveBeenCalled();
  controller.abort();
  release();
  await expect(opening).rejects.toThrow();
  expect(f.create).not.toHaveBeenCalled();
});

it('does not open the replacement channel if duty closes while the old connection is disposing', async () => {
  let admitted = true;
  const f = setup(true, undefined, () => admitted);
  await f.communication.open(f.channel);
  const opening = f.communication.open({ ...f.channel, id: 'two' });
  admitted = false;
  f.release();
  await expect(opening).rejects.toThrow('Session changed');
  expect(f.create).toHaveBeenCalledOnce();
  expect(f.second.startStream).not.toHaveBeenCalled();
});

const onScreen = { id: 'one', accommodationId: 'hotel', taskId: null, name: 'One' } as NonNullable<
  Parameters<typeof useCommunication>[5]
>;
it('gives the channel on screen its resources back once admission returns after a resume', async () => {
  const f = setup(true, undefined, undefined, onScreen);
  await vi.waitFor(() =>
    expect(f.create).toHaveBeenCalledExactlyOnceWith(
      'hotel',
      'one',
      'One',
      expect.objectContaining({ verifyAccess: expect.any(Function), isVerified: expect.any(Function) }),
    ),
  );
  expect(f.first.startStream).toHaveBeenCalledOnce();
});

it('leaves a channel that is not on screen, or while admission is closed, unopened', () => {
  const closed = setup(false, undefined, undefined, onScreen);
  const away = setup(true);
  expect(closed.create).not.toHaveBeenCalled();
  expect(away.create).not.toHaveBeenCalled();
});

it('shows a refused restore on the screen and reports it', async () => {
  const verify = vi.fn().mockRejectedValue(new Error('Shift ended'));
  const f = setup(true, verify, undefined, onScreen);
  await vi.waitFor(() => expect(f.runtime.reportError).toHaveBeenCalledOnce());
  expect(f.create).not.toHaveBeenCalled();
  expect(f.render().restoreError).toEqual(new Error('Shift ended'));
});

it('asks again only when the user taps retry, and clears the error once the restore worked', async () => {
  const verify = vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(undefined);
  const f = setup(true, verify, undefined, onScreen);
  await vi.waitFor(() => expect(f.runtime.reportError).toHaveBeenCalledOnce());
  // Rendering again does not retry: one automatic restore per admission.
  f.render();
  f.render();
  expect(verify).toHaveBeenCalledOnce();

  f.render().retryRestore();
  await vi.waitFor(() =>
    expect(f.create).toHaveBeenCalledExactlyOnceWith(
      'hotel',
      'one',
      'One',
      expect.objectContaining({ verifyAccess: expect.any(Function), isVerified: expect.any(Function) }),
    ),
  );
  expect(f.render().restoreError).toBeNull();
});

it('keeps a refused restore bounded: it fails again on retry without trying by itself', async () => {
  const verify = vi.fn().mockRejectedValue(new Error('Offline'));
  const f = setup(true, verify, undefined, onScreen);
  await vi.waitFor(() => expect(f.runtime.reportError).toHaveBeenCalledOnce());
  f.render().retryRestore();
  await vi.waitFor(() => expect(f.runtime.reportError).toHaveBeenCalledTimes(2));
  f.render();
  f.render();
  expect(verify).toHaveBeenCalledTimes(2);
  expect(f.render().restoreError).toEqual(new Error('Offline'));
});

it('drops the error with the admission and offers no retry for a channel that is not on screen', async () => {
  const verify = vi.fn().mockRejectedValue(new Error('Offline'));
  const f = setup(true, verify, undefined, onScreen);
  await vi.waitFor(() => expect(f.runtime.reportError).toHaveBeenCalledOnce());
  expect(f.render({ enabled: false }).restoreError).toBeNull();
  f.render({ onScreen: null }).retryRestore();
  f.render({ enabled: false, onScreen }).retryRestore();
  expect(verify).toHaveBeenCalledOnce();
});

it('lets only a channel the user opens, not a restore, ask to be in its voice again', async () => {
  const restored = setup(true, undefined, undefined, onScreen);
  await vi.waitFor(() => expect(restored.create).toHaveBeenCalledOnce());
  expect(restored.forgetLeave).not.toHaveBeenCalled();

  const opened = setup();
  await opened.communication.open(opened.channel);
  expect(opened.forgetLeave).toHaveBeenCalledExactlyOnceWith('hotel', 'one');
});

it('asks to be in the voice again before the channel is shown, so its screen finds the question settled when it mounts', async () => {
  const f = setup();
  let shown: unknown = 'not asked';
  f.forgetLeave.mockImplementation(() => {
    shown = f.render().internal;
  });
  await f.communication.open(f.channel);
  expect(f.forgetLeave).toHaveBeenCalledOnce();
  expect(shown).toBeNull();
  expect(f.render().internal).not.toBeNull();
});

it('asks to be in the voice again when the channel is already open', async () => {
  const f = setup();
  await f.communication.open(f.channel);
  await f.communication.open(f.channel);
  expect(f.create).toHaveBeenCalledOnce();
  expect(f.forgetLeave).toHaveBeenCalledTimes(2);
});

it('does not ask to be in the voice again when the channel could not be opened', async () => {
  const f = setup(false);
  await expect(f.communication.open(f.channel)).rejects.toThrow();
  expect(f.forgetLeave).not.toHaveBeenCalled();
});

it('keeps internal voice and private chat resources through pending and failed resume verification', async () => {
  let verified = true;
  const f = setup(true, undefined, () => verified);
  await f.communication.open(f.channel);
  await f.communication.open({ ...f.channel, id: 'task', taskId: 'task' });
  const before = f.render();
  verified = false;
  const checking = f.render();
  expect(checking.internal).toBe(before.internal);
  expect(checking.task).toBe(before.task);
  // Repeated renders after a failed network check retain both resources as well.
  expect(f.render().internal).toBe(before.internal);
  expect(f.first.dispose).not.toHaveBeenCalled();
  expect(f.second.dispose).not.toHaveBeenCalled();
  await expect(checking.open({ ...f.channel, id: 'new' })).rejects.toThrow('Communication is unavailable');
  verified = true;
  expect(f.render().internal).toBe(before.internal);
  expect(f.create).toHaveBeenCalledTimes(2);
});

it.each(['shift over', 'sign out', 'scope change', 'accommodation change'])(
  'disposes both connections on %s',
  async (reason) => {
    const f = setup();
    await f.communication.open(f.channel);
    await f.communication.open({ ...f.channel, id: 'task', taskId: 'task' });
    if (reason === 'sign out') {
      hooks.slots.forEach((slot) => {
        if (typeof slot.cleanup === 'function') slot.cleanup();
      });
    } else {
      f.render(
        reason === 'shift over'
          ? { enabled: false }
          : reason === 'scope change'
            ? { scope: 'next' }
            : { accommodationId: 'next' },
      );
    }
    expect(f.first.dispose).toHaveBeenCalledOnce();
    expect(f.second.dispose).toHaveBeenCalledOnce();
    f.release();
  },
);

it('stops audio at the local shift deadline while retaining the established chat and channel intent', async () => {
  const f = setup();
  await f.communication.open(f.channel);
  const before = f.render();
  f.render({ voiceOnDuty: false });
  expect(f.first.voice.mediaDisconnected).toHaveBeenCalledOnce();
  expect(f.first.dispose).not.toHaveBeenCalled();
  expect(f.render({ voiceOnDuty: false }).internal).toBe(before.internal);
});
