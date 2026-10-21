import { expect, it } from 'vitest';
import { processMonitoringSchema } from './configuration.schema';

const entry = {
  processId: 'checkout',
  processVersion: 2,
  elementId: 'inspect',
  metricType: 'PROCESSING',
  thresholdSeconds: 180,
};

it('keeps waiting, processing and process versions separate', () => {
  const entries = [entry, { ...entry, metricType: 'WAITING' }, { ...entry, processVersion: 3 }];
  expect(processMonitoringSchema.parse({ entries, revision: 1 }).entries).toHaveLength(3);
});

it('rejects duplicate and invalid thresholds instead of coercing or defaulting', () => {
  expect(processMonitoringSchema.safeParse({ entries: [entry, entry], revision: 1 }).success).toBe(false);
  expect(processMonitoringSchema.safeParse({ entries: [{ ...entry, thresholdSeconds: 0 }], revision: 1 }).success).toBe(
    false,
  );
  expect(processMonitoringSchema.safeParse({ entries: [{ ...entry, metricType: 'TOTAL' }], revision: 1 }).success).toBe(
    false,
  );
  expect(processMonitoringSchema.safeParse({ entries: [], revision: 0 }).success).toBe(true);
  expect(processMonitoringSchema.safeParse({ entries: [], revision: -1 }).success).toBe(false);
});
