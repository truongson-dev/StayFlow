import type { ApiResult, HttpClient } from '@repo/shared/api';
import { monotonicNow } from '@repo/shared/lib';
import type { CoordinatedStoragePort, StoragePort } from '@repo/shared/platform';
import {
  createProcessStepApi,
  type OpenedProcessCase,
  type ProcessAbandonReason,
  type ProcessCaseSubject,
  type ProcessStepBody,
  type ProcessStepLifecycle,
} from '../api/process-step-api';
import { ProcessStepProblem } from './process-step-problem';
import { createStepJournal, journalKey, type CaseRecord, type QueuedStep } from './step-journal';

/** First wait after a failure; each further failure of the same case doubles it. */
export const PROCESS_STEP_RETRY_BASE_MS = 2_000;
/** No wait is longer: an app that stays open keeps trying every five minutes until the step expires. */
export const PROCESS_STEP_RETRY_MAX_MS = 5 * 60_000;
/** Answers of the server (5xx/408/429) a step survives; a network that is down does not use this up. */
export const PROCESS_STEP_MAX_ATTEMPTS = 8;
/** A step that waited this long is dropped: the case it described has long since ended. */
export const PROCESS_STEP_QUEUE_TTL_MS = 24 * 60 * 60_000;
/** Waiting steps one case keeps. */
export const PROCESS_STEP_QUEUE_LIMIT = 50;
/** Cases without waiting steps stay known (for their sequence counter) this long after their last step. */
export const PROCESS_CASE_RETENTION_MS = 7 * 24 * 60 * 60_000;
/** Cases kept in the record; only those without waiting steps are ever forgotten to stay below it. */
export const PROCESS_CASE_LIMIT = 100;

export interface ProcessStepEvent {
  processId: string;
  elementId: string;
  lifecycle: ProcessStepLifecycle;
  /** The activity the token goes to when the path is not unique, or the earlier one an ATE_ABORT goes back to. */
  next?: string;
}

export interface ProcessStepClientDependencies {
  client: HttpClient;
  /** Where waiting steps and sequence counters live. A coordinated port also serializes several tabs or windows. */
  storage: StoragePort | CoordinatedStoragePort;
  /** Whose steps these are (the staff or guest session): another scope never sees them and never sends them. */
  scope: string;
  /** Every step that will not be recorded and every storage failure; the app logs it. Must not throw. */
  onError?: (problem: ProcessStepProblem) => void;
  /** Monotonic milliseconds. Defaults to the clock every session store uses. */
  now?: () => number;
  /** Wall-clock milliseconds, used only for expiry and for a case this process did not open itself. */
  wallNow?: () => number;
  /** Runs `run` once after `delayMs`; returns its cancel. Defaults to `setTimeout`. */
  schedule?: (run: () => void, delayMs: number) => () => void;
}

/** The guest dropping the attempt a case holds, reported in the order of the case's moments. */
export interface ProcessAbandonEvent {
  processId: string;
  reason: ProcessAbandonReason;
}

type Attempt =
  | { kind: 'done' }
  | { kind: 'rejected'; status?: number }
  | { kind: 'retry'; counted: boolean; waitMs?: number }
  /** The session was refused: the step is no fault of its own, so it waits for the next `flush`, not for a retry. */
  | { kind: 'unauthorized' }
  | { kind: 'stopped' };

const defaultSchedule = (run: () => void, delayMs: number) => {
  const timer = setTimeout(run, delayMs);
  return () => clearTimeout(timer);
};

function judge(result: ApiResult<unknown>): Attempt {
  if (result.ok) return { kind: 'done' };
  const { error } = result;
  if (error.kind !== 'http') {
    if (error.kind === 'aborted') return { kind: 'stopped' };
    // An unreachable network may come back; an answer that does not parse will not parse better later.
    return error.kind === 'network' ? { kind: 'retry', counted: false } : { kind: 'rejected' };
  }
  if (error.status >= 500 || error.status === 408 || error.status === 429) {
    return {
      kind: 'retry',
      counted: true,
      ...(error.retryAfterSeconds !== undefined ? { waitMs: error.retryAfterSeconds * 1000 } : {}),
    };
  }
  // The shared client already renewed the session once; a 401 that survives it says nothing about the step.
  if (error.status === 401) return { kind: 'unauthorized' };
  return { kind: 'rejected', status: error.status };
}

/**
 * Reports the moments of a BPMN process case (SCHEDULE, START, COMPLETE, ATE_ABORT) to Analytics without ever holding
 * up the screen that happened.
 *
 * ```text
 * step() ─► number taken + step saved ─► POST now ─┬─ ok ───────────► removed from the journal
 *                                                   ├─ 4xx ──────────► removed, reported
 *                                                   ├─ 401 ──────────► kept, nothing sent until flush()
 *                                                   └─ network/5xx ──► kept ─► retry with backoff, flush(), restart
 * ```
 *
 * - The sequence number of a case only grows and is saved before the step goes out, so a restart can never reuse one
 *   (the backend would take the new step for a replay and record nothing).
 * - The step itself is saved with it and leaves the journal only after a 2xx or an answer that refuses it for good, so
 *   a step the app was killed in the middle of sending goes out again, in order, on the next start; the backend takes
 *   the same `clientSeq` once.
 * - A case is sent in order. While steps of a case wait, later ones queue behind them: the backend refuses a step that
 *   arrives out of position.
 * - A 401 that the shared client's session renewal did not cure is about the session, not the step: every step stays
 *   saved and nothing is sent until the next `flush()` (the app calls it when a session is back), and the 4xx that do
 *   refuse a step stay final.
 * - A step that did not go out when it happened carries `clientElapsedMs`, the monotonic time since the case opened,
 *   so the backend records the moment it happened and not the moment it finally arrived.
 * - `step` and `flush` never reject; `openCase` rejects with `ApiRequestError` because without a case id there is
 *   nothing to report on.
 */
export function createProcessStepClient({
  client,
  storage,
  scope,
  onError = () => undefined,
  now = monotonicNow,
  wallNow = Date.now,
  schedule = defaultSchedule,
}: ProcessStepClientDependencies) {
  const api = createProcessStepApi(client);
  const journal = createStepJournal({ storage, key: journalKey(scope), onProblem: onError });
  const abort = new AbortController();
  /** Monotonic time the cases this process opened were opened at. A restart loses it; the wall clock then stands in. */
  const marks = new Map<string, number>();
  const lanes = new Map<string, Promise<void>>();
  const retries = new Map<string, () => void>();
  const failures = new Map<string, number>();
  /** Steps reported on time, without anything ahead of them: they go out without an elapsed time, the server's clock is theirs. */
  const onTime = new Set<string>();
  let disposed = false;
  /** The session was refused: nothing is sent until `flush`. */
  let unauthorized = false;

  function report(problem: ProcessStepProblem) {
    try {
      onError(problem);
    } catch {
      // A logger that throws must not reach the screen that reported a step.
    }
  }

  /** One case sends one request at a time, in the order its steps were reported. */
  function inLane(caseId: string, work: () => Promise<void>): Promise<void> {
    const guarded = async () => {
      try {
        await work();
      } catch (cause) {
        report(new ProcessStepProblem('unexpected', undefined, { cause }));
      }
    };
    const next = (lanes.get(caseId) ?? Promise.resolve()).then(guarded);
    lanes.set(caseId, next);
    void next.then(() => {
      if (lanes.get(caseId) === next) lanes.delete(caseId);
    });
    return next;
  }

  async function send(accommodationId: string, caseId: string, step: QueuedStep, withElapsed: boolean) {
    if ('abandon' in step) {
      return judge(
        await api.abandon(
          accommodationId,
          caseId,
          {
            processId: step.processId,
            reason: step.abandon,
            ...(withElapsed ? { clientElapsedMs: step.clientElapsedMs } : {}),
          },
          abort.signal,
        ),
      );
    }
    const body: ProcessStepBody = {
      processId: step.processId,
      elementId: step.elementId,
      lifecycle: step.lifecycle,
      ...(step.next !== undefined ? { next: step.next } : {}),
      clientSeq: step.clientSeq,
      ...(withElapsed ? { clientElapsedMs: step.clientElapsedMs } : {}),
    };
    return judge(await api.record(accommodationId, caseId, body, abort.signal));
  }

  function cancelRetry(caseId: string) {
    retries.get(caseId)?.();
    retries.delete(caseId);
  }

  function scheduleRetry(caseId: string, waitMs = 0) {
    if (disposed) return;
    cancelRetry(caseId);
    const failed = (failures.get(caseId) ?? 0) + 1;
    failures.set(caseId, failed);
    const backoff = Math.min(PROCESS_STEP_RETRY_BASE_MS * 2 ** (failed - 1), PROCESS_STEP_RETRY_MAX_MS);
    const delay = Math.min(Math.max(backoff, waitMs), PROCESS_STEP_RETRY_MAX_MS);
    retries.set(
      caseId,
      schedule(() => {
        retries.delete(caseId);
        void inLane(caseId, () => drain(caseId));
      }, delay),
    );
  }

  async function removeStep(caseId: string, clientSeq: number) {
    await journal.mutate((draft) => {
      const record = draft.cases[caseId];
      if (record) record.queue = record.queue.filter((step) => step.clientSeq !== clientSeq);
    });
  }

  /** Sends the waiting steps of a case in order until one fails for a reason that may pass. */
  async function drain(caseId: string): Promise<void> {
    for (;;) {
      if (disposed || unauthorized) return;
      let expired = 0;
      const head = await journal.mutate((draft) => {
        const record = draft.cases[caseId];
        if (!record) return null;
        const wall = wallNow();
        record.queue = record.queue.filter((step) => {
          const alive = wall - step.queuedAt <= PROCESS_STEP_QUEUE_TTL_MS;
          if (!alive) expired += 1;
          return alive;
        });
        const first = record.queue[0];
        return first ? { accommodationId: record.accommodationId, step: { ...first } } : null;
      });
      for (let i = 0; i < expired; i += 1) report(new ProcessStepProblem('expired'));
      if (!head) {
        cancelRetry(caseId);
        failures.delete(caseId);
        return;
      }
      const stepKey = `${caseId}:${head.step.clientSeq}`;
      const attempt = await send(head.accommodationId, caseId, head.step, !onTime.has(stepKey));
      onTime.delete(stepKey);
      if (attempt.kind === 'stopped') return;
      if (attempt.kind === 'unauthorized') {
        unauthorized = true;
        return;
      }
      if (attempt.kind === 'done' || attempt.kind === 'rejected') {
        if (attempt.kind === 'rejected') report(new ProcessStepProblem('rejected', attempt.status));
        failures.delete(caseId);
        await removeStep(caseId, head.step.clientSeq);
        continue;
      }
      const exhausted = await journal.mutate((draft) => {
        const step = draft.cases[caseId]?.queue.find((queued) => queued.clientSeq === head.step.clientSeq);
        if (!step || !attempt.counted) return false;
        step.attempts += 1;
        return step.attempts >= PROCESS_STEP_MAX_ATTEMPTS;
      });
      if (exhausted) {
        report(new ProcessStepProblem('exhausted'));
        failures.delete(caseId);
        await removeStep(caseId, head.step.clientSeq);
        continue;
      }
      scheduleRetry(caseId, attempt.waitMs);
      return;
    }
  }

  /** Forgets cases that ended long ago so the record stays small; a case with waiting steps is never forgotten. */
  function prune(cases: Record<string, CaseRecord>, wall: number) {
    const idle = Object.entries(cases)
      .filter(([, record]) => record.queue.length === 0)
      .sort(([, a], [, b]) => a.touchedAt - b.touchedAt);
    let count = Object.keys(cases).length;
    for (const [caseId, record] of idle) {
      if (count <= PROCESS_CASE_LIMIT && wall - record.touchedAt <= PROCESS_CASE_RETENTION_MS) break;
      delete cases[caseId];
      marks.delete(caseId);
      count -= 1;
    }
  }

  async function reportStep(
    caseId: string,
    event: ProcessStepEvent | ProcessAbandonEvent,
    mono: number,
    wall: number,
    delayed: boolean,
  ) {
    const reserved = await journal.mutate((draft) => {
      const record = draft.cases[caseId];
      if (!record) return { kind: 'unknown' as const };
      const mark = marks.get(caseId);
      const elapsed = Math.max(0, Math.round(mark !== undefined ? mono - mark : wall - record.openedWallMs));
      record.seq += 1;
      record.touchedAt = wall;
      if (record.queue.length >= PROCESS_STEP_QUEUE_LIMIT) return { kind: 'full' as const };
      const moment = { clientSeq: record.seq, clientElapsedMs: elapsed, queuedAt: wall, attempts: 0 };
      const step: QueuedStep =
        'reason' in event
          ? { processId: event.processId, abandon: event.reason, ...moment }
          : {
              processId: event.processId,
              elementId: event.elementId,
              lifecycle: event.lifecycle,
              ...(event.next !== undefined ? { next: event.next } : {}),
              ...moment,
            };
      const first = record.queue.length === 0;
      record.queue.push(step);
      return { kind: 'saved' as const, first, clientSeq: step.clientSeq };
    });
    if (reserved.kind === 'unknown') return report(new ProcessStepProblem('unknown-case'));
    if (reserved.kind === 'full') return report(new ProcessStepProblem('queue-full'));
    // Saved before it is sent: whatever happens to the request, the step is still in the journal.
    if (!reserved.first) {
      if (!retries.has(caseId)) scheduleRetry(caseId);
      return;
    }
    if (!delayed && !unauthorized) onTime.add(`${caseId}:${reserved.clientSeq}`);
    await drain(caseId);
  }

  /**
   * Starts the clock and the sequence counter of a case this client reports on. [openedAt] is when the server opened a
   * case someone else opened earlier, so the time of a delayed step counts from that opening.
   */
  async function register(accommodationId: string, caseId: string, openedAt?: string) {
    // The clock starts when the answer arrives: a step can then never claim a moment before the server opened the case.
    const wall = wallNow();
    const openedWallMs = openedAt === undefined ? wall : Math.min(wall, Date.parse(openedAt) || wall);
    if (!marks.has(caseId)) marks.set(caseId, now() - (wall - openedWallMs));
    await journal.mutate((draft) => {
      // A case this client already numbered steps for goes on from its last number: a repeat would read as a replay.
      const known = draft.cases[caseId];
      if (known) {
        known.touchedAt = wall;
        return;
      }
      draft.cases[caseId] = { accommodationId, openedWallMs, seq: 0, touchedAt: wall, queue: [] };
      prune(draft.cases, wall);
    });
  }

  return {
    /**
     * Opens a case where a person opens it (a screen, a dialog) and starts its clock. Rejects when the case cannot be
     * opened; callers decide whether the screen goes on without one.
     */
    async openCase(input: {
      accommodationId: string;
      processId: string;
      subject: ProcessCaseSubject;
    }): Promise<OpenedProcessCase> {
      const opened = await api.open(
        input.accommodationId,
        { processId: input.processId, subject: input.subject },
        abort.signal,
      );
      await register(input.accommodationId, opened.caseId, opened.created ? undefined : opened.openedAt);
      return opened;
    },

    /**
     * Takes up a case another endpoint opened (a guest request is opened by its own screen's call, not by `openCase`)
     * so its moments can be reported. Adopting a case this client already knows changes nothing: its sequence counter
     * must never go back.
     */
    adoptCase(input: { accommodationId: string; caseId: string }): Promise<void> {
      return register(input.accommodationId, input.caseId);
    },

    /**
     * Reports one moment of a case. Fire-and-forget: the returned promise settles when the step went out or was queued,
     * never rejects, and may be ignored.
     */
    step(caseId: string, event: ProcessStepEvent): Promise<void> {
      if (disposed) return Promise.resolve();
      const mono = now();
      const wall = wallNow();
      const delayed = lanes.has(caseId);
      return inLane(caseId, () => reportStep(caseId, event, mono, wall, delayed));
    },

    /**
     * Reports that the guest dropped the attempt the case holds, in the same order as its steps. Fire-and-forget like
     * `step`: a report that is lost is covered by the desk opening the room's checkout.
     */
    abandon(caseId: string, event: ProcessAbandonEvent): Promise<void> {
      if (disposed) return Promise.resolve();
      const mono = now();
      const wall = wallNow();
      const delayed = lanes.has(caseId);
      return inLane(caseId, () => reportStep(caseId, event, mono, wall, delayed));
    },

    /** Sends every waiting step now, in order: the app calls it at start and when the network is back. */
    async flush(): Promise<void> {
      if (disposed) return;
      unauthorized = false;
      const state = await journal.read();
      const waiting = Object.entries(state.cases).filter(([, record]) => record.queue.length > 0);
      await Promise.all(
        waiting.map(([caseId]) => {
          cancelRetry(caseId);
          return inLane(caseId, () => drain(caseId));
        }),
      );
    },

    /** Stops retrying and aborts requests in flight. Waiting steps stay saved for the next start. */
    dispose() {
      disposed = true;
      abort.abort();
      retries.forEach((cancel) => cancel());
      retries.clear();
    },
  };
}

export type ProcessStepClient = ReturnType<typeof createProcessStepClient>;
