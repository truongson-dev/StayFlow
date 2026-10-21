/**
 * Why a reported step will never reach the backend, or why its record could not be kept. Reported through `onError`
 * so the app can log it; it carries no step data, only the reason, and the HTTP status when the server refused.
 */
export const PROCESS_STEP_PROBLEMS = [
  /** The server refused the step for good (a 4xx other than 401/408/429, or an answer that does not parse). */
  'rejected',
  /** The server kept answering 5xx/408/429 until the retry budget ran out. */
  'exhausted',
  /** The step waited in the queue longer than a process case is worth reporting. */
  'expired',
  /** The case was never opened through this client, or its record is gone. */
  'unknown-case',
  /** The case already holds as many waiting steps as the queue keeps. */
  'queue-full',
  /** Reading or writing the persistent queue failed; the queue then lives for this session only. */
  'storage',
  /** Something this client did not foresee failed; the step is lost, the screen is not affected. */
  'unexpected',
] as const;
export type ProcessStepProblemReason = (typeof PROCESS_STEP_PROBLEMS)[number];

export class ProcessStepProblem extends Error {
  override readonly name = 'ProcessStepProblem';
  constructor(
    readonly reason: ProcessStepProblemReason,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(`Process step: ${reason}${status === undefined ? '' : ` (${status})`}`, options);
  }
}
