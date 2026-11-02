import { describe, expect, it } from 'vitest';
import { requestProgressSteps } from './request-presentation';

describe('guest request progress follows task lifecycle', () => {
  it.each(['broadcasted', 'escalated_to_reception'] as const)(
    '%s waits for staff after successful submission',
    (status) => {
      const steps = requestProgressSteps(status);
      expect(steps.map(({ tone }) => tone)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
      expect(steps[1]?.label).toBe('Đang tìm nhân viên');
    },
  );
  it.each(['claimed', 'force_assigned'] as const)('%s shows staff working', (status) => {
    expect(requestProgressSteps(status).map(({ tone }) => tone)).toEqual(['done', 'done', 'current', 'upcoming']);
  });
  it('completion finishes all preceding stages', () => {
    expect(requestProgressSteps('completed').map(({ tone }) => tone)).toEqual(['done', 'done', 'done', 'current']);
  });
  it.each(['cancelled_by_guest', 'cancelled_by_reception'] as const)(
    '%s does not invent earlier staff assignment',
    (status) => {
      expect(requestProgressSteps(status).map(({ tone }) => tone)).toEqual([
        'done',
        'upcoming',
        'upcoming',
        'cancelled',
      ]);
    },
  );
});
