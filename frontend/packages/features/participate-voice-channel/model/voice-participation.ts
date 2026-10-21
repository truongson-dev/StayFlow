import { runAbortable, monotonicNow, elapsedDeadline } from '@repo/shared/lib';
import { createStore } from 'zustand/vanilla';
import { ApiRequestError, type HttpClient } from '@repo/shared/api';
import {
  VoiceMediaError,
  VoiceTeardownError,
  type VoiceMediaPort,
  type VoiceTeardownStep,
  type VoiceBackgroundRegistration,
  type VoiceBackgroundEvent,
  type VoicePermission,
  type VoicePermissionState,
} from '@repo/shared/platform';
import { createVoiceParticipationActions, type VoiceLeaveReason } from '../api/voice-api';
import { budgetedStep } from './budgeted-step';

export interface VoiceParticipationState {
  /** `permission`: the join is held until the user has granted what the platform needs; see `permissions`. */
  phase: 'idle' | 'joining' | 'permission' | 'connected' | 'reconnecting' | 'leaving' | 'standby';
  transmitting: boolean;
  /**
   * A live session ended on its own (the connection dropped, the lease expired, background access was revoked) and
   * nobody has joined since. A leave the user asked for never sets it.
   */
  ended: boolean;
  /** Identity of the retained ended notice; survives screen remounts and cleanup state updates. */
  endedEvent?: object;
}
/** Who ends a session: the user asked to leave, or the session ended on its own. */
export type VoiceLeaveInitiator = 'user' | 'system';
/** What the permission step shows; only meaningful while the phase is `permission`. */
export interface VoicePermissionsState {
  rows: readonly VoicePermissionState[];
}
export interface VoiceParticipationDependencies {
  now?: () => number;
  client: HttpClient;
  media: VoiceMediaPort;
  accommodationId: string;
  channelId: string;
  onChanged?: () => void | Promise<void>;
  onError?: (error: unknown) => void;
  /** App defers background requests until an in-progress credential rotation settles. */
  waitForCredentials?: (signal: AbortSignal) => Promise<void>;
  /** Admission for a new transport, checked after platform permission prompts as well. */
  beforeJoin?: (signal: AbortSignal) => Promise<void>;
  /** Optional owner policy after an unexpected interruption and successful local teardown. */
  onInterrupted?: (error: unknown) => void;
}
/** The lease or media credential the server issued was already unusable when the join needed it. */
class VoiceLeaseError extends Error {}

/** The reason the backend records for a join that failed; a normal leave sends none. */
function leaveReason(error: unknown): VoiceLeaveReason {
  if (error instanceof VoiceMediaError) return error.failure;
  if (error instanceof VoiceLeaseError) return 'LEASE_INVALID';
  return 'CLIENT_ERROR';
}

/** One step of switching voice off on this phone within its budget: what went wrong with it, as a list that may be empty. */
async function localStep(
  step: VoiceTeardownStep,
  run: () => Promise<void>,
  timeoutMs: number,
): Promise<{ step: VoiceTeardownStep; error: unknown }[]> {
  try {
    await runAbortable(run, { timeoutMs });
    return [];
  } catch (error) {
    return [{ step, error }];
  }
}

/** Budget for the media connect, the one join step that brings the network transport up. */
const connectBudgetMs = 15000;

/** What the platform answers to "may I join" gets this long; a native or storage read that hangs must not hold the join. */
const permissionCheckBudgetMs = 3000;

/**
 * Whether a permission keeps the join waiting: a required one that is missing, or an optional one nobody asked about
 * yet. An optional permission is asked once, so declining it, skipping it or a block never keeps anyone waiting.
 */
const holdsJoin = ({ status, required, asked }: VoicePermissionState) =>
  status !== 'granted' && (required || (status === 'denied' && !asked));

/** Credentials are transient function locals, never in the store or Query cache.
 * Commands serialize media access. leave invalidates pending join/PTT synchronously.
 */
export function createVoiceParticipation({
  client,
  media,
  accommodationId,
  channelId,
  onChanged,
  onError,
  waitForCredentials,
  beforeJoin,
  onInterrupted,
  now = monotonicNow,
}: VoiceParticipationDependencies) {
  const actions = createVoiceParticipationActions(client, accommodationId, channelId);
  const store = createStore<VoiceParticipationState>(() => ({ phase: 'idle', transmitting: false, ended: false }));
  const permissions = createStore<VoicePermissionsState>(() => ({ rows: [] }));
  let generation = 0;
  let transmitRevision = 0;
  let reconnecting = false;
  let active = new AbortController();
  let sessionId: string | null = null;
  let leaseExpiresAt = 0;
  let leaseMilliseconds = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let leaseTimer: ReturnType<typeof setTimeout> | undefined;
  let heartbeatFailures = 0;
  let signalSupported = false;
  let backgroundRegistration: VoiceBackgroundRegistration | null = null;
  let unsubscribeBackground: (() => void) | undefined;
  let parking = false;
  let resumePending = false;
  let parkPending = false;
  const wakeIds = new Set<string>();
  let backgroundExpiryTimer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  let permissionWake: (() => void) | undefined;
  let permissionChanged = false;
  let permissionPending = false;
  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const pending = queue.then(operation);
    queue = pending.catch(() => undefined);
    return pending;
  }
  function clearTimers() {
    clearTimeout(timer);
    clearTimeout(leaseTimer);
  }
  /**
   * Switches voice off on this phone, starting now: it never waits for the queue or the network. The microphone is
   * released first and the media disconnected after it, so the disconnect never races a release still in flight on the
   * same room; each step has its own budget and the disconnect runs whatever became of the release. The background
   * service does not depend on either and runs beside them. The result is what failed, or null.
   */
  function teardownLocal(): Promise<VoiceTeardownError | null> {
    const background = media.background;
    const switchMediaOff = async () => [
      ...(await localStep('STOP_TRANSMITTING', () => media.setTransmitting(false), 3000)),
      ...(await localStep('MEDIA_DISCONNECT', () => media.disconnect(), 3000)),
    ];
    return Promise.all([
      switchMediaOff(),
      background ? localStep('BACKGROUND_LEAVE', () => background.leave(), 5000) : [],
    ]).then((outcomes) => {
      const failures = outcomes.flat();
      return failures.length
        ? new VoiceTeardownError(
            failures.map(({ step }) => step),
            'Voice could not be switched off on this device',
            { cause: new AggregateError(failures.map(({ error }) => error)) },
          )
        : null;
    });
  }
  /**
   * Ends the session: the local teardown (started by the caller when it must not wait for the queue, else here), then
   * the server's side of it. Only a local teardown that failed rejects: a server step that failed has nothing for the
   * user to do, because the lease expires on its own, so it is reported to `onError` and the leave still succeeds.
   */
  async function cleanup(reason?: VoiceLeaveReason, local = teardownLocal()) {
    clearTimers();
    store.setState({ phase: 'leaving', transmitting: false });
    clearTimeout(backgroundExpiryTimer);
    wakeIds.clear();
    unsubscribeBackground?.();
    unsubscribeBackground = undefined;
    const background = backgroundRegistration;
    backgroundRegistration = null;
    const id = sessionId;
    const server = Promise.allSettled([
      background
        ? runAbortable((signal) => actions.revokeBackground(background.deviceId, signal), { timeoutMs: 3000 }).catch(
            (error: unknown) => {
              const http = error instanceof ApiRequestError && error.error.kind === 'http' ? error.error.status : null;
              if (http !== 401 && http !== 403 && http !== 404) throw error;
            },
          )
        : Promise.resolve(),
      id === null
        ? Promise.resolve()
        : runAbortable((signal) => actions.leave(id, signal, reason), { timeoutMs: 3000 }).then(() => {
            sessionId = null;
          }),
    ]);
    const teardownError = await local;
    for (const outcome of await server) if (outcome.status === 'rejected') onError?.(outcome.reason);
    store.setState({ phase: 'idle', transmitting: false });
    try {
      await runAbortable(
        async () => {
          await onChanged?.();
        },
        { timeoutMs: 1000 },
      );
    } catch (error) {
      onError?.(error);
    }
    if (teardownError) throw teardownError;
  }
  function leave(initiator: VoiceLeaveInitiator = 'system') {
    ++generation;
    active.abort();
    clearTimers();
    const { phase, ended, endedEvent } = store.getState();
    const live = phase === 'connected' || phase === 'reconnecting';
    const didEnd = initiator === 'system' && (live || ended);
    store.setState({
      phase: 'leaving',
      transmitting: false,
      ended: didEnd,
      endedEvent: didEnd ? (endedEvent ?? {}) : undefined,
    });
    // Local teardown starts now, even when a network/SDK operation is pending; the queued cleanup awaits this very run.
    const local = teardownLocal();
    return enqueue(() => cleanup(undefined, local));
  }
  function fail(error: unknown) {
    // Background failures are observable; local media still always tears down.
    onError?.(error);
    void interrupt(error).catch((cleanupError: unknown) => onError?.(cleanupError));
  }
  async function interrupt(error: unknown) {
    const leaving = leave();
    const epoch = generation;
    await leaving;
    if (epoch === generation) onInterrupted?.(error);
  }
  function watchLease(epoch: number) {
    clearTimeout(leaseTimer);
    leaseTimer = setTimeout(
      () => {
        if (epoch === generation) fail(new Error('Voice session lease expired'));
      },
      Math.max(0, leaseExpiresAt - now()),
    );
  }
  function scheduleHeartbeat(epoch: number, interval: number, delay = interval) {
    timer = setTimeout(
      () => {
        void enqueue(async () => {
          if (epoch !== generation || sessionId === null || parking) return;
          const id = sessionId;
          let requestStarted: number | undefined;
          let requestTimeout = 0;
          try {
            let remainingLease = leaseExpiresAt - now();
            if (remainingLease <= 0) throw new Error('Voice session lease expired');
            if (waitForCredentials)
              await runAbortable(waitForCredentials, { signal: active.signal, timeoutMs: remainingLease });
            if (epoch !== generation) return;
            remainingLease = leaseExpiresAt - now();
            if (remainingLease <= 0) throw new Error('Voice session lease expired');
            requestStarted = now();
            requestTimeout = Math.min(3000, remainingLease);
            const session = await runAbortable((signal) => actions.heartbeat(id, signal), {
              signal: active.signal,
              timeoutMs: requestTimeout,
            });
            if (epoch !== generation) return;
            if (now() >= leaseExpiresAt) throw new Error('Voice session lease expired');
            if (session.id !== id || session.leftAt !== null) throw new Error('Unexpected or closed voice session');
            const renewedDeadline = requestStarted + leaseMilliseconds;
            if (renewedDeadline <= now()) throw new Error('Voice session lease expired');
            leaseExpiresAt = renewedDeadline;
            watchLease(epoch);
            heartbeatFailures = 0;
            scheduleHeartbeat(epoch, interval);
          } catch (error) {
            if (epoch !== generation) return;
            if (active.signal.aborted) throw error;
            const remaining = leaseExpiresAt - now();
            if (remaining <= 0) throw new Error('Voice session lease expired', { cause: error });
            const detail = error instanceof ApiRequestError ? error.error : undefined;
            const transient =
              detail?.kind === 'network' ||
              (detail?.kind === 'http' &&
                (detail.status === 408 || detail.status === 429 || (detail.status >= 500 && detail.status <= 599)));
            const ownTimeout =
              requestStarted !== undefined &&
              error instanceof Error &&
              error.name === 'AbortError' &&
              now() - requestStarted >= requestTimeout;
            if (!transient && !ownTimeout) throw error;
            const backoff = 1000 * 2 ** Math.min(heartbeatFailures++, 3);
            const retryAfter = detail?.kind === 'http' ? (detail.retryAfterSeconds ?? 0) * 1000 : 0;
            scheduleHeartbeat(epoch, interval, Math.max(backoff, retryAfter));
          }
        }).catch((error: unknown) => {
          if (epoch === generation) fail(error);
        });
      },
      Math.max(0, Math.min(delay, leaseExpiresAt - now())),
    );
  }
  async function startLease(result: Awaited<ReturnType<typeof actions.join>>, epoch: number, requestStarted: number) {
    sessionId = result.session.id;
    leaseMilliseconds = result.leaseSeconds * 1000;
    leaseExpiresAt = requestStarted + leaseMilliseconds;
    signalSupported = result.backgroundPttSupported;
    const remaining = elapsedDeadline(result.tokenExpiresAt, result.session.lastSeenAt, requestStarted) - now();
    if (remaining <= 0 || leaseExpiresAt <= now() || result.heartbeatIntervalSeconds >= result.leaseSeconds)
      throw new VoiceLeaseError('Invalid voice lease or expired media credential');
    await budgetedStep(() => media.connect({ url: result.serverUrl, token: result.accessToken }), {
      signal: active.signal,
      timeoutMs: connectBudgetMs,
    });
    if (epoch !== generation) return;
    if (leaseExpiresAt <= now()) throw new VoiceLeaseError('Voice session lease expired');
    await budgetedStep(() => media.setTransmitting(false), { signal: active.signal, timeoutMs: 3000 });
    if (epoch !== generation) return;
    if (leaseExpiresAt <= now()) throw new VoiceLeaseError('Voice session lease expired');
    if (media.startHeartbeat) {
      if (waitForCredentials)
        await budgetedStep(waitForCredentials, {
          signal: active.signal,
          timeoutMs: Math.max(1, leaseExpiresAt - now()),
        });
      if (epoch !== generation) return;
      if (leaseExpiresAt <= now()) throw new VoiceLeaseError('Voice session lease expired');
      await budgetedStep(
        () =>
          media.startHeartbeat!({
            sessionId: result.session.id,
            intervalMs: result.heartbeatIntervalSeconds * 1000,
            leaseMs: leaseMilliseconds,
            leaseDeadlineMs: leaseExpiresAt,
            onFailure: (error) => {
              if (epoch === generation) fail(error);
            },
          }),
        { signal: active.signal, timeoutMs: 3000 },
      );
    } else {
      watchLease(epoch);
      scheduleHeartbeat(epoch, result.heartbeatIntervalSeconds * 1000, 0);
    }
    if (epoch === generation) store.setState({ phase: 'connected', transmitting: false });
  }
  async function acknowledgeWakes(epoch: number) {
    if (!backgroundRegistration || epoch !== generation || store.getState().phase !== 'connected') return;
    for (const wakeId of [...wakeIds]) {
      await actions.acknowledgeBackground(backgroundRegistration.deviceId, wakeId, active.signal);
      if (epoch !== generation) return;
      wakeIds.delete(wakeId);
    }
  }
  function park() {
    if (
      !backgroundRegistration ||
      parking ||
      parkPending ||
      store.getState().phase === 'idle' ||
      store.getState().phase === 'leaving'
    )
      return;
    parkPending = true;
    clearTimers();
    ++transmitRevision;
    void enqueue(async () => {
      parkPending = false;
      if (!backgroundRegistration || parking) return;
      parking = true;
      clearTimers();
      const id = sessionId;
      sessionId = null;
      const results = await Promise.allSettled([
        runAbortable(() => media.setTransmitting(false), { timeoutMs: 3000 }),
        runAbortable(() => media.background!.parkMedia(), { timeoutMs: 5000 }),
        id ? runAbortable((signal) => actions.leave(id, signal), { timeoutMs: 3000 }) : Promise.resolve(),
      ]);
      if (!backgroundRegistration) return;
      // RTC leave is best effort: its server lease still expires. Local transport
      // must close successfully so background registration cannot mask broken media.
      if (results[1]?.status === 'rejected') throw results[1].reason;
      store.setState({ phase: 'standby', transmitting: false });
      await onChanged?.();
    }).catch(fail);
  }
  function resumeBackground() {
    if (!backgroundRegistration || resumePending || (!parking && !parkPending)) return;
    resumePending = true;
    const epoch = generation;
    void enqueue(async () => {
      if (epoch !== generation || !backgroundRegistration || !parking) return;
      if (waitForCredentials) await budgetedStep(waitForCredentials, { signal: active.signal, timeoutMs: 3000 });
      if (epoch !== generation) return;
      parking = false;
      store.setState({ phase: 'reconnecting', transmitting: false });
      if (beforeJoin) await budgetedStep(beforeJoin, { signal: active.signal, timeoutMs: 10000 });
      if (epoch !== generation) return;
      const started = now();
      const result = await budgetedStep((requestSignal) => actions.join(requestSignal), {
        signal: active.signal,
        timeoutMs: 3000,
      });
      await startLease(result, epoch, started);
      await acknowledgeWakes(epoch);
      await onChanged?.();
    })
      .catch(fail)
      .finally(() => {
        resumePending = false;
      });
  }
  async function prepareBackground(
    result: Awaited<ReturnType<typeof actions.join>>,
    epoch: number,
    requestStarted: number,
  ) {
    const background = media.background;
    const backgroundPttExpiresAt = result.backgroundPttExpiresAt;
    if (!background || !result.backgroundPttSupported || !backgroundPttExpiresAt) return;
    const earlyEvents: VoiceBackgroundEvent[] = [];
    const receive = (event: VoiceBackgroundEvent) => {
      if (epoch !== generation) return;
      if (!backgroundRegistration) {
        earlyEvents.push(event);
        return;
      }
      if (event.type === 'left') {
        void leave().catch(onError ?? (() => undefined));
        return;
      }
      if (event.type === 'transmit-end') {
        void setTransmitting(false).catch(onError ?? (() => undefined));
        return;
      }
      if (event.type === 'standby') park();
      if (event.type === 'wake' && event.wakeId) wakeIds.add(event.wakeId);
      if (event.type === 'wake' || event.type === 'foreground') {
        resumeBackground();
        if (!parking && !parkPending) void acknowledgeWakes(epoch).catch(onError ?? (() => undefined));
      }
      if (event.type === 'token' && backgroundRegistration.token !== event.token) {
        const replacement = { ...backgroundRegistration, token: event.token };
        void actions
          .registerBackground(replacement, active.signal)
          .then((registered) => {
            if (epoch === generation) {
              backgroundRegistration = replacement;
              return background.setExpiry(registered.expiresAt);
            }
          })
          .catch(onError ?? (() => undefined));
      }
    };
    unsubscribeBackground = background.subscribe(receive);
    const registration = await budgetedStep(() => background.prepare(backgroundPttExpiresAt), {
      signal: active.signal,
      timeoutMs: 10000,
    });
    if (epoch !== generation) return;
    backgroundRegistration = registration;
    // A join the user is watching: neither the server nor the native side may hold it without a budget.
    const registered = await budgetedStep((signal) => actions.registerBackground(registration, signal), {
      signal: active.signal,
      timeoutMs: 3000,
    });
    if (epoch !== generation) return;
    await budgetedStep(() => background.setExpiry(registered.expiresAt), {
      signal: active.signal,
      timeoutMs: 3000,
    });
    for (const event of earlyEvents.splice(0)) receive(event);
    // The app's trusted monotonic clock guards the shift locally; the server
    // independently validates it on every registration, push and media join.
    const remaining = elapsedDeadline(registered.expiresAt, result.session.lastSeenAt, requestStarted) - now();
    if (remaining <= 0) throw new Error('Background voice work shift expired');
    backgroundExpiryTimer = setTimeout(() => {
      if (epoch === generation) void leave().catch(onError ?? (() => undefined));
    }, remaining);
  }
  /** Something the permission step waits on changed: an answered request, or the user back from the settings. */
  function permissionsChanged() {
    if (permissionWake) permissionWake();
    else permissionChanged = true;
  }
  /**
   * Holds the join until every required permission is granted (and every optional one was asked about once), checked
   * afresh on each join. This runs before
   * the session is created, so the user can take as long as they need and no join budget or foreground service
   * start is running while a system prompt is open.
   */
  async function resolvePermissions(signal: AbortSignal) {
    const port = media.permissions;
    if (!port) return;
    const unsubscribe = port.subscribe(permissionsChanged);
    try {
      for (;;) {
        permissionChanged = false;
        const rows = await budgetedStep(() => port.check(), { signal, timeoutMs: permissionCheckBudgetMs });
        if (!rows.some(holdsJoin)) return;
        permissions.setState({ rows });
        store.setState({ phase: 'permission', transmitting: false });
        if (!permissionChanged)
          await runAbortable(
            () =>
              new Promise<void>((resolve) => {
                permissionWake = resolve;
              }),
            { signal },
          ).finally(() => {
            permissionWake = undefined;
          });
      }
    } finally {
      unsubscribe();
    }
  }
  /** Runs the answer to one row of the open sheet; the join continues by itself once nothing holds it any more. */
  async function answerPermission(
    permission: VoicePermission,
    answer: (port: NonNullable<typeof media.permissions>, row: VoicePermissionState) => Promise<unknown>,
    allowed: (row: VoicePermissionState) => boolean = () => true,
  ) {
    const port = media.permissions;
    const row = permissions.getState().rows.find((candidate) => candidate.permission === permission);
    if (!port || store.getState().phase !== 'permission' || permissionPending || !row || row.status === 'granted')
      return;
    if (!allowed(row)) return;
    permissionPending = true;
    try {
      await answer(port, row);
    } finally {
      permissionPending = false;
      permissionsChanged();
    }
  }
  /**
   * The user tapped one permission row of the sheet. A permission recorded as blocked is asked for first: the system
   * may have lifted the block ("ask every time", auto-revoke of an unused app), and a real block answers at once
   * without showing anything. Only a permission that is still blocked sends the user to the app settings.
   */
  function requestPermission(permission: VoicePermission) {
    return answerPermission(permission, async (port, row) => {
      const status = await port.request(permission);
      if (row.status === 'blocked' && status === 'blocked') await port.openSettings();
    });
  }
  /** The user goes on without an optional permission, which is not asked about again. */
  function skipPermission(permission: VoicePermission) {
    return answerPermission(
      permission,
      (port) => port.skip(permission),
      (row) => !row.required,
    );
  }
  /**
   * The sheet asking for the permissions went away without an answer, because the user moved on: the join waiting on
   * it ends here, so nothing keeps spinning and nothing connects later with nobody looking.
   */
  function cancelPermissions() {
    if (store.getState().phase === 'permission') void leave().catch(onError ?? (() => undefined));
  }
  function joinWithPhase(phase: 'joining' | 'reconnecting') {
    const epoch = ++generation;
    active.abort();
    active = new AbortController();
    const signal = active.signal;
    clearTimers();
    // Joining again answers the notice that the last session ended on its own.
    if (store.getState().ended) store.setState({ ended: false, endedEvent: undefined });
    return enqueue(async () => {
      if (epoch !== generation) return;
      if (sessionId !== null) await cleanup();
      heartbeatFailures = 0;
      reconnecting = false;
      store.setState({ phase, transmitting: false });
      try {
        parking = false;
        await resolvePermissions(signal);
        if (epoch !== generation) return;
        store.setState({ phase, transmitting: false });
        if (beforeJoin) await budgetedStep(beforeJoin, { signal, timeoutMs: 10000 });
        if (epoch !== generation) return;
        const requestStarted = now();
        const result = await budgetedStep((requestSignal) => actions.join(requestSignal), { signal, timeoutMs: 3000 });
        sessionId = result.session.id;
        await prepareBackground(result, epoch, requestStarted);
        if (epoch !== generation) return;
        await startLease(result, epoch, requestStarted);
        if (epoch !== generation) return;
        await acknowledgeWakes(epoch);
        await onChanged?.();
      } catch (error) {
        if (epoch !== generation) return;
        // The step that stopped the join is what the user is told; a teardown that failed on top of it is only reported.
        await cleanup(leaveReason(error)).catch((cleanupError: unknown) => {
          onError?.(cleanupError);
          if (phase === 'reconnecting') throw cleanupError;
        });
        if (epoch === generation && phase === 'reconnecting') store.setState({ phase, transmitting: false });
        throw error;
      }
    });
  }
  function setTransmitting(enabled: boolean) {
    const epoch = generation;
    const revision = ++transmitRevision;
    if (!enabled) {
      // Releasing PTT must not wait behind heartbeat, credentials, or SDK enable.
      store.setState({ transmitting: false });
      return runAbortable(() => media.setTransmitting(false), { signal: active.signal, timeoutMs: 3000 });
    }
    return enqueue(async () => {
      if (epoch !== generation || revision !== transmitRevision) return;
      if (store.getState().phase !== 'connected') throw new Error('Voice is not connected');
      // Native owns renewed deadlines; the fallback must also check on user input
      // when elapsed time advanced during sleep before its watchdog could run.
      if (!media.startHeartbeat && now() >= leaseExpiresAt) {
        const error = new Error('Voice session lease expired');
        fail(error);
        throw error;
      }
      if (signalSupported && sessionId) {
        await runAbortable((signal) => actions.signalTransmission(sessionId!, true, signal), {
          signal: active.signal,
          timeoutMs: 4500,
        });
        if (epoch !== generation || revision !== transmitRevision) return;
      }
      await runAbortable(() => media.setTransmitting(true), { signal: active.signal, timeoutMs: 3000 });
      if (epoch !== generation) return;
      if (!media.startHeartbeat && now() >= leaseExpiresAt) {
        const error = new Error('Voice session lease expired');
        fail(error);
        throw error;
      }
      if (revision !== transmitRevision) {
        await runAbortable(() => media.setTransmitting(false), { signal: active.signal, timeoutMs: 3000 });
        return;
      }
      store.setState({ transmitting: true });
    });
  }
  function mediaDisconnected() {
    if (
      parking ||
      parkPending ||
      store.getState().phase === 'standby' ||
      store.getState().phase === 'idle' ||
      store.getState().phase === 'leaving'
    )
      return Promise.resolve();
    return interrupt(new Error('Voice media disconnected'));
  }
  function mediaReconnecting() {
    const phase = store.getState().phase;
    if (phase === 'idle' || phase === 'leaving') return;
    reconnecting = true;
    ++transmitRevision;
    store.setState({ phase: phase === 'joining' ? 'joining' : 'reconnecting', transmitting: false });
    void setTransmitting(false).catch(onError ?? (() => undefined));
  }
  function mediaReconnected() {
    if (!reconnecting) return;
    reconnecting = false;
    if (store.getState().phase === 'reconnecting') store.setState({ phase: 'connected', transmitting: false });
  }
  return {
    store,
    permissions,
    join: () => joinWithPhase('joining'),
    /** Rebuild a lost transport while keeping its reconnecting state visible during admission. */
    reconnect: () => joinWithPhase('reconnecting'),
    requestPermission,
    skipPermission,
    cancelPermissions,
    leave,
    setTransmitting,
    mediaDisconnected,
    mediaReconnecting,
    mediaReconnected,
  };
}
