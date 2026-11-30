import { useCallback, useEffect, useRef, useState } from 'react';
import { isInternalChannel, type Channel } from '@repo/entities/conversation';
import type { PlatformRuntime } from '../providers/platform-runtime';

type Connection = {
  channel: Channel;
  generation: number;
  resource: ReturnType<PlatformRuntime['communication']['channel']>;
};

/**
 * Keep one internal voice channel and at most one private task/checkout chat stream per Mobile session.
 * Closing the established workspace disposes them; fresh write admission is independent of resource lifetime.
 * `onScreen`, the internal channel still shown, gets its resources back once admission returns. That restore is
 * not the user opening the channel, so it never undoes a leave. If it fails the screen is told (`restoreError`) and
 * `retryRestore` asks again, once per tap.
 */
export function useCommunication(
  runtime: Pick<PlatformRuntime, 'communication' | 'resources' | 'getSessionScope' | 'reportError'>,
  scope: string,
  enabled = true,
  verifyAccess?: () => Promise<void>,
  isAdmissionCurrent: () => boolean = () => true,
  onScreen: Channel | null = null,
  options: { accommodationId?: string; voiceOnDuty?: boolean; onDutyRejected?: () => void } = {},
) {
  const { accommodationId, voiceOnDuty = true } = options;
  const current = useRef<{ internal: Connection | null; task: Connection | null }>({ internal: null, task: null });
  const [internal, setInternal] = useState<Connection | null>(null);
  const [task, setTask] = useState<Connection | null>(null);
  const locked = useRef(false);
  const mounted = useRef(true);
  const available = useRef(enabled);
  available.current = enabled;
  const admission = useRef({ verifyAccess, isAdmissionCurrent, onDutyRejected: options.onDutyRejected });
  admission.current = { verifyAccess, isAdmissionCurrent, onDutyRejected: options.onDutyRejected };
  const lifecycle = useRef(0);
  const [busy, setBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<unknown>(null);
  const closeTask = useCallback(async () => {
    const previous = current.current.task;
    current.current.task = null;
    if (mounted.current) setTask(null);
    await previous?.resource.dispose();
  }, []);
  useEffect(() => {
    mounted.current = true;
    setInternal(null);
    setTask(null);
    setBusy(false);
    setRestoreError(null);
    restored.current = null;
    const slots = current.current;
    return () => {
      mounted.current = false;
      lifecycle.current += 1;
      locked.current = false;
      const connections = [slots.internal, slots.task];
      slots.internal = null;
      slots.task = null;
      for (const connection of connections)
        if (connection) void connection.resource.dispose().catch(runtime.reportError);
    };
  }, [runtime, scope, accommodationId, enabled]);
  // The local deadline closes audio even while duty cannot be read; the established conversation stays mounted.
  useEffect(() => {
    if (!voiceOnDuty) void internal?.resource.voice.mediaDisconnected().catch(runtime.reportError);
  }, [voiceOnDuty, internal, runtime]);
  function restore(channel: Channel) {
    setRestoreError(null);
    return openChannel(channel).catch((error: unknown) => {
      if (mounted.current) setRestoreError(error);
      runtime.reportError(error);
    });
  }
  // One automatic restore per admission; a refusal is shown with a retry instead of being tried again in a loop.
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) {
      restored.current = null;
      return;
    }
    if (!onScreen || internal || busy || restored.current === onScreen.id) return;
    restored.current = onScreen.id;
    void restore(onScreen);
  }, [enabled, onScreen, internal, busy]);
  function retryRestore() {
    if (enabled && onScreen) void restore(onScreen);
  }
  /** The user opens a channel: unlike a restore, this asks to be in its voice once more. */
  async function open(channel: Channel, signal?: AbortSignal) {
    await openChannel(channel, signal, true);
    setRestoreError(null);
  }
  /**
   * `userOpened`: the question about the voice is settled before anything shows the channel, because the screen
   * decides whether to join the moment it mounts.
   */
  async function openChannel(channel: Channel, signal?: AbortSignal, userOpened = false) {
    const askToBeInVoice = () => {
      if (userOpened) runtime.communication.forgetLeave(channel.accommodationId, channel.id);
    };
    if (signal?.aborted) throw new Error('Channel navigation cancelled');
    if (!isAdmissionCurrent() || !available.current || !mounted.current || runtime.getSessionScope() !== scope)
      throw new Error('Communication is unavailable');
    if (locked.current) throw new Error('A channel is already opening');
    const openingLifecycle = lifecycle.current;
    locked.current = true;
    setBusy(true);
    try {
      if (verifyAccess) await verifyAccess();
      if (
        !isAdmissionCurrent() ||
        signal?.aborted ||
        !available.current ||
        !mounted.current ||
        openingLifecycle !== lifecycle.current ||
        runtime.getSessionScope() !== scope
      )
        throw new Error('Communication is unavailable');
      const key = isInternalChannel(channel) ? 'internal' : 'task';
      const previous = current.current[key];
      if (previous?.channel.id === channel.id && previous.generation === runtime.resources.generation) {
        askToBeInVoice();
        return;
      }
      current.current[key] = null;
      if (key === 'internal') setInternal(null);
      else setTask(null);
      await previous?.resource.dispose();
      if (
        !isAdmissionCurrent() ||
        signal?.aborted ||
        !available.current ||
        !mounted.current ||
        openingLifecycle !== lifecycle.current ||
        runtime.getSessionScope() !== scope
      )
        throw new Error('Session changed');
      const next = {
        channel,
        generation: runtime.resources.generation,
        resource: runtime.communication.channel(channel.accommodationId, channel.id, channel.name, {
          verifyAccess: async () => {
            await admission.current.verifyAccess?.();
          },
          isVerified: () => admission.current.isAdmissionCurrent(),
          onRejected: () => admission.current.onDutyRejected?.(),
        }),
      };
      askToBeInVoice();
      current.current[key] = next;
      if (key === 'internal') setInternal(next);
      else setTask(next);
      next.resource.startStream();
    } finally {
      if (openingLifecycle === lifecycle.current) {
        locked.current = false;
        if (mounted.current) setBusy(false);
      }
    }
  }
  return {
    internal: enabled ? internal : null,
    task: enabled ? task : null,
    busy: enabled && busy,
    restoreError: enabled ? restoreError : null,
    open,
    retryRestore,
    closeTask,
  };
}
