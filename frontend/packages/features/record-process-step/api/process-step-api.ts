import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

/**
 * What a BPMN case is about: the id travels with the case so reports can join it to the stay. An `ARRIVAL` (the
 * accommodation id) is opened before anything is known and bound by its first check-in commit; `CHECKIN_GROUP` is a
 * declaration code's group id.
 */
export const processCaseSubjectTypeSchema = z.enum([
  'BOOKING',
  'RESERVATION',
  'BOOKING_ROOM',
  'CHECKIN_GROUP',
  'ARRIVAL',
]);
export type ProcessCaseSubjectType = z.infer<typeof processCaseSubjectTypeSchema>;

/** XES lifecycle moments a screen can report; the backend rejects any other and the machine steps it owns. */
export const processStepLifecycleSchema = z.enum(['SCHEDULE', 'START', 'COMPLETE', 'ATE_ABORT']);
export type ProcessStepLifecycle = z.infer<typeof processStepLifecycleSchema>;

export interface ProcessCaseSubject {
  type: ProcessCaseSubjectType;
  id: string;
}

export const openedProcessCaseSchema = z.object({
  processId: z.string().min(1),
  version: z.number().int().positive(),
  caseId: z.string().min(1),
  openedAt: z.string().min(1),
  /** False when the subject already had this process's case open and the call answers with that one (a stay's checkout). */
  created: z.boolean(),
});
export type OpenedProcessCase = z.infer<typeof openedProcessCaseSchema>;

/** `applied: false` is a replay of a number the case already took: a no-op that still means "recorded". */
export const recordedProcessStepSchema = z.object({ applied: z.boolean() });

/** One step as the endpoint takes it. `clientElapsedMs` is sent only for a step that did not go out when it happened. */
export interface ProcessStepBody {
  processId: string;
  elementId: string;
  lifecycle: ProcessStepLifecycle;
  /** The activity the token goes to when the path is not unique, or the earlier one an ATE_ABORT goes back to. */
  next?: string;
  clientSeq: number;
  clientElapsedMs?: number;
}

/** `abandoned: false` is a case that was no unconfirmed attempt (any more): nothing was recorded, which is no failure. */
export const abandonedProcessCaseSchema = z.object({ abandoned: z.boolean() });

/** Why a guest's screen drops the attempt it began; the one reason the endpoint takes from a screen. */
export const processAbandonReasonSchema = z.enum(['guest_cancelled']);
export type ProcessAbandonReason = z.infer<typeof processAbandonReasonSchema>;

/** One abandon as the endpoint takes it. `clientElapsedMs` is sent only for a report that did not go out when it happened. */
export interface ProcessAbandonBody {
  processId: string;
  reason: ProcessAbandonReason;
  clientElapsedMs?: number;
}

export const processCasesPath = (accommodationId: string) =>
  `/api/analytic/accommodations/${encodeURIComponent(accommodationId)}/process-cases`;

/** Every call always carries a JSON body: a bodiless POST becomes a single 0x00 byte under `expo/fetch`. */
export function createProcessStepApi(client: HttpClient) {
  return {
    open: async (
      accommodationId: string,
      input: { processId: string; subject: ProcessCaseSubject },
      signal?: AbortSignal,
    ) =>
      unwrapApiResult(
        await client.request(processCasesPath(accommodationId), openedProcessCaseSchema, {
          method: 'POST',
          json: { processId: input.processId, subject: input.subject },
          signal,
        }),
      ),
    /** Resolves to the raw result: the caller decides what a failure means for a step. */
    record: (accommodationId: string, caseId: string, body: ProcessStepBody, signal?: AbortSignal) =>
      client.request(
        `${processCasesPath(accommodationId)}/${encodeURIComponent(caseId)}/steps`,
        recordedProcessStepSchema,
        { method: 'POST', json: body, signal },
      ),
    /** The guest dropped the attempt the case holds; resolves to the raw result like `record`. */
    abandon: (accommodationId: string, caseId: string, body: ProcessAbandonBody, signal?: AbortSignal) =>
      client.request(
        `${processCasesPath(accommodationId)}/${encodeURIComponent(caseId)}/abandon`,
        abandonedProcessCaseSchema,
        { method: 'POST', json: body, signal },
      ),
  };
}
