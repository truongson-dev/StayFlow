import { createTaskInputSchema, type CreateTaskInput } from '@repo/features/create-task';
import type { ServiceRequestCase } from '@repo/features/start-service-request-case';
import { ApiRequestError, isApiErrorCode } from '@repo/shared/api';
import type { FileInput } from '@repo/shared/platform';
import type { RequestSubmission } from '@/widgets/guest-requests';
import { validateMessageFiles } from '@repo/entities/conversation';

/** Why a submission failed, for guest-facing recovery: a used or rejected case is never retried. */
type RequestSubmissionFailure = NonNullable<RequestSubmission['error']>;

export function requestSubmissionFailure(error: unknown): RequestSubmissionFailure {
  const code = error instanceof ApiRequestError && error.error.kind === 'http' ? error.error.code : undefined;
  if (!isApiErrorCode(code)) return 'failed';
  return code === 'COMMUNICATION_CHANNEL_READ_ONLY'
    ? 'upload-closed'
    : code === 'TASK_PROCESS_CONFLICT'
      ? 'case-used'
      : code === 'TASK_PROCESS_INVALID_INPUT'
        ? 'case-invalid'
        : 'failed';
}

/**
 * The backend aborts a case still at entry 30 minutes after it opened (BPMN-02); a form kept open longer than this
 * opens a new case instead, so a submission never races that abort.
 */
export const REQUEST_CASE_MAX_AGE_MS = 25 * 60 * 1000;

/**
 * App coordinates the process case, task creation and chat upload. The case opens when the form is shown (`openCase`)
 * and is reused by retries until a task consumes it or it reaches [REQUEST_CASE_MAX_AGE_MS]; retries after creation
 * reuse the created task and message ID.
 */
export function createRequestSubmission(actions: {
  startCase: () => Promise<ServiceRequestCase>;
  create: (input: CreateTaskInput) => Promise<{ id: string }>;
  send: (taskId: string, messageId: string, files: readonly FileInput[]) => Promise<unknown>;
  messageId: () => string;
  created: (id: string) => void;
  now?: () => number;
}) {
  const now = actions.now ?? Date.now;
  let current: { id: string; messageId: string; files: readonly FileInput[] } | null = null;
  let processCase: Promise<ServiceRequestCase> | null = null;
  let caseOpenedAt = 0;
  let pending = false;
  const begin = () => {
    if (processCase && now() - caseOpenedAt < REQUEST_CASE_MAX_AGE_MS) return processCase;
    const started = actions.startCase();
    processCase = started;
    caseOpenedAt = now();
    // A failed start is retried by the next interaction or submission.
    started.catch(() => {
      if (processCase === started) processCase = null;
    });
    return started;
  };
  return {
    /**
     * The case the form works in: opened when first asked for, the open one afterwards. Null once a task exists, which
     * keeps its own. Rejects when no case can be opened; the submission then tries again and reports that failure.
     */
    openCase() {
      return current ? Promise.resolve(null) : begin();
    },
    reset() {
      if (!pending) current = null;
    },
    async submit(input: CreateTaskInput, files: readonly FileInput[]) {
      if (pending) throw new Error('Request submission is already pending');
      pending = true;
      try {
        if (!current) {
          const taskInput = createTaskInputSchema.parse(input);
          if (files.length) validateMessageFiles(files);
          const messageId = actions.messageId();
          const link = await begin();
          let task: { id: string };
          try {
            task = await actions.create({ ...taskInput, ...link });
          } catch (error) {
            if (requestSubmissionFailure(error) !== 'failed') processCase = null;
            throw error;
          }
          processCase = null;
          current = { id: task.id, messageId, files: [...files] };
          actions.created(task.id);
        }
        if (current.files.length) await actions.send(current.id, current.messageId, current.files);
        return current.id;
      } finally {
        pending = false;
      }
    },
  };
}
