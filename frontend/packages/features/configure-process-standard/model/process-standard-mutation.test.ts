import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { processStandardInputSchema, processStandardMutationOptions } from './process-standard-mutation';

const base = { processVersion: 3, elementId: 'Task_A', metricType: 'PROCESSING' as const };

describe('process standard input', () => {
  it('needs a whole-second value exactly when the mode is manual', () => {
    expect(processStandardInputSchema.safeParse({ ...base, mode: 'MANUAL', manualSeconds: 90 }).success).toBe(true);
    expect(processStandardInputSchema.safeParse({ ...base, mode: 'AUTO' }).success).toBe(true);
    expect(processStandardInputSchema.safeParse({ ...base, mode: 'MANUAL' }).success).toBe(false);
    expect(processStandardInputSchema.safeParse({ ...base, mode: 'AUTO', manualSeconds: 90 }).success).toBe(false);
    expect(processStandardInputSchema.safeParse({ ...base, mode: 'MANUAL', manualSeconds: 0 }).success).toBe(false);
    expect(processStandardInputSchema.safeParse({ ...base, mode: 'MANUAL', manualSeconds: 90.5 }).success).toBe(false);
  });
});

describe('processStandardMutationOptions', () => {
  it('puts the setting on the process and refreshes only that process report', async () => {
    const requestVoid = vi.fn().mockResolvedValue({ ok: true, data: undefined });
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
    const options = processStandardMutationOptions(
      { requestVoid } as unknown as HttpClient,
      queryClient,
      'scope',
      'hotel 1',
      'Process_CheckIn',
    );

    await options.mutationFn({ ...base, mode: 'MANUAL', manualSeconds: 90 });
    await options.onSuccess();

    expect(requestVoid).toHaveBeenCalledWith(
      '/api/analytic/accommodations/hotel%201/process-maps/Process_CheckIn/standards',
      {
        method: 'PUT',
        json: { ...base, mode: 'MANUAL', manualSeconds: 90 },
      },
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['process-map', 'scope', 'hotel 1', 'report', 'Process_CheckIn'],
    });
  });
});
