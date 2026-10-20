import { runAbortable } from '@repo/shared/lib';
import { VoiceMediaError } from '@repo/shared/platform';

/**
 * One step of bringing a voice join up, with the time it may take. A step that outlives its budget fails the join
 * with the typed `CONNECT_TIMEOUT` step, so the app words it and the backend records it like the media connect running
 * out. A step the join's own signal cancelled stays the cancellation `runAbortable` ends it with: the user moved on,
 * nothing timed out. An error the step raises itself passes through unchanged.
 */
export async function budgetedStep<T>(
  run: (signal: AbortSignal) => Promise<T>,
  { signal, timeoutMs }: { signal: AbortSignal; timeoutMs: number },
): Promise<T> {
  let stepSignal: AbortSignal | undefined;
  try {
    return await runAbortable(
      (signalOfStep) => {
        stepSignal = signalOfStep;
        return run(signalOfStep);
      },
      { signal, timeoutMs },
    );
  } catch (error) {
    if (stepSignal?.aborted && !signal.aborted)
      throw new VoiceMediaError('CONNECT_TIMEOUT', 'Voice join step timed out', { cause: error });
    throw error;
  }
}
