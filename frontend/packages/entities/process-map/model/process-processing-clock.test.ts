import { describe, expect, it } from 'vitest';
import { processProcessingClock } from './process-processing-clock';

describe('live processing clock', () => {
  it('crosses the applied threshold even without a new stream event or report', () => {
    const input = { elapsedSeconds: 59, thresholdSeconds: 60, paused: false, receivedAt: 1000 };
    expect(processProcessingClock({ ...input, now: 2000 })).toEqual({ elapsedSeconds: 60, status: 'GREEN' });
    expect(processProcessingClock({ ...input, now: 3000 })).toEqual({ elapsedSeconds: 61, status: 'RED' });
  });
  it('freezes a paused clock and does not fabricate missing measurements or thresholds', () => {
    expect(
      processProcessingClock({ elapsedSeconds: 59, thresholdSeconds: 60, paused: true, receivedAt: 1000, now: 9000 }),
    ).toEqual({ elapsedSeconds: 59, status: null });
    expect(processProcessingClock({ elapsedSeconds: null, thresholdSeconds: 60, paused: false }).status).toBeNull();
    expect(processProcessingClock({ elapsedSeconds: 100, thresholdSeconds: null, paused: false }).status).toBeNull();
  });
});
