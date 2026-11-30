import type { TransitionStatus } from './process-map';

/** Advance a server-measured clock using time since receipt, never the browser/server wall-clock difference. */
export function processProcessingClock(input: {
  elapsedSeconds: number | null;
  thresholdSeconds: number | null;
  paused: boolean;
  receivedAt?: number;
  now?: number;
}): { elapsedSeconds: number | null; status: TransitionStatus | null } {
  const elapsedSeconds =
    input.elapsedSeconds == null
      ? null
      : input.elapsedSeconds +
        (!input.paused && input.receivedAt != null && input.now != null
          ? Math.max(0, input.now - input.receivedAt) / 1000
          : 0);
  return {
    elapsedSeconds,
    status:
      input.paused || elapsedSeconds == null || input.thresholdSeconds == null
        ? null
        : elapsedSeconds > input.thresholdSeconds
          ? 'RED'
          : 'GREEN',
  };
}
