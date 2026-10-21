import { z } from 'zod';
import type { CoordinatedStoragePort, StoragePort } from '@repo/shared/platform';
import { processAbandonReasonSchema, processStepLifecycleSchema } from '../api/process-step-api';
import { ProcessStepProblem } from './process-step-problem';

const queuedMomentShape = {
  clientSeq: z.number().int().nonnegative(),
  /** Monotonic time from the case opening to the moment the step happened. */
  clientElapsedMs: z.number().int().nonnegative(),
  /** Wall clock at the step, only used to let a step that waited too long expire. */
  queuedAt: z.number().int().nonnegative(),
  /** Answers of the server (5xx/408/429) this step has had; an unreachable network does not count. */
  attempts: z.number().int().nonnegative(),
};

const queuedProcessStepSchema = z.strictObject({
  processId: z.string().min(1),
  elementId: z.string().min(1),
  lifecycle: processStepLifecycleSchema,
  next: z.string().min(1).optional(),
  ...queuedMomentShape,
});
export type QueuedProcessStep = z.infer<typeof queuedProcessStepSchema>;

/** The guest dropping the attempt a case holds waits in the same queue, behind the steps that came before it. */
const queuedAbandonSchema = z.strictObject({
  processId: z.string().min(1),
  abandon: processAbandonReasonSchema,
  ...queuedMomentShape,
});
export type QueuedAbandon = z.infer<typeof queuedAbandonSchema>;

const queuedStepSchema = z.union([queuedProcessStepSchema, queuedAbandonSchema]);
export type QueuedStep = z.infer<typeof queuedStepSchema>;

const caseRecordSchema = z.strictObject({
  accommodationId: z.string().min(1),
  /** Wall clock when the opening answer arrived: the elapsed time of a case this process did not open itself. */
  openedWallMs: z.number().int().nonnegative(),
  /** Last client sequence handed out for the case; the next step takes this plus one. */
  seq: z.number().int().nonnegative(),
  touchedAt: z.number().int().nonnegative(),
  queue: z.array(queuedStepSchema),
});
export type CaseRecord = z.infer<typeof caseRecordSchema>;

const journalSchema = z.strictObject({ version: z.literal(1), cases: z.record(z.string(), caseRecordSchema) });
export type JournalState = z.infer<typeof journalSchema>;

export const journalKey = (scope: string) => `stayflow:process-steps:v1:${encodeURIComponent(scope)}`;

export interface StepJournal {
  /** Current state, never throwing: an unreadable store reads as the session's own copy. */
  read(): Promise<JournalState>;
  /**
   * Applies `change` to a fresh copy under the cross-context lock, then writes it. A failing store is reported and
   * the copy kept in memory, so steps keep flowing for this session.
   */
  mutate<T>(change: (draft: JournalState) => T): Promise<T>;
}

/**
 * The persistent record of the cases a client reports on: their sequence counters and the steps waiting to be resent.
 * One JSON document per scope (session or guest), read fresh for every change because other tabs or windows of the
 * same app may write it too.
 */
export function createStepJournal({
  storage,
  key,
  onProblem,
}: {
  storage: StoragePort | CoordinatedStoragePort;
  key: string;
  onProblem: (problem: ProcessStepProblem) => void;
}): StepJournal {
  /** Last document this session wrote or read; the fallback while storage refuses. */
  let memory: string | null = null;
  let storageFailing = false;
  let chain: Promise<unknown> = Promise.resolve();

  const failStorage = (cause: unknown) => {
    if (storageFailing) return;
    storageFailing = true;
    onProblem(new ProcessStepProblem('storage', undefined, { cause }));
  };

  async function load(): Promise<JournalState> {
    let raw: string | null = null;
    try {
      raw = await storage.get(key);
      storageFailing = false;
    } catch (cause) {
      failStorage(cause);
    }
    raw ??= memory;
    if (raw === null) return { version: 1, cases: {} };
    try {
      return journalSchema.parse(JSON.parse(raw));
    } catch (cause) {
      // A corrupt or foreign document is discarded; keeping it would stop every later step from being counted.
      onProblem(new ProcessStepProblem('storage', undefined, { cause }));
      return { version: 1, cases: {} };
    }
  }

  async function store(state: JournalState) {
    const raw = JSON.stringify(state);
    memory = raw;
    try {
      await storage.set(key, raw);
      storageFailing = false;
    } catch (cause) {
      failStorage(cause);
    }
  }

  function serialized<T>(operation: () => Promise<T>): Promise<T> {
    const pending = chain.then(() => ('exclusive' in storage ? storage.exclusive(key, operation) : operation()));
    chain = pending.catch(() => undefined);
    return pending;
  }

  return {
    read: () => serialized(load),
    mutate: <T>(change: (draft: JournalState) => T) =>
      serialized(async () => {
        const draft = await load();
        const result = change(draft);
        await store(draft);
        return result;
      }),
  };
}
