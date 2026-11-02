import { describe, expect, it } from 'vitest';
import type { ProcessCaseItem } from '@repo/entities/process-map';
import { caseChip, caseStepLabel } from './process-case-rows';

const visit = (elementId: string, label: string | null) => ({
  elementId,
  label,
  elementType: null,
  startedAt: '2026-10-29T01:00:00Z',
  completedAt: null,
  assigneeId: null,
  assigneeName: null,
});
const item = (patch: Partial<ProcessCaseItem>) =>
  ({ status: 'COMPLETED', currentStep: null, steps: [], ...patch }) as ProcessCaseItem;

describe('caseStepLabel', () => {
  it('names the step an open case is on', () => {
    expect(
      caseStepLabel(item({ status: 'RUNNING', currentStep: { elementId: 'A', label: 'Nhập' } }), () => undefined),
    ).toBe('Nhập');
  });

  it('names the last step a finished case passed, and falls back to the map name', () => {
    const steps = [visit('A', 'Nhập'), visit('B', null)];
    expect(caseStepLabel(item({ steps }), (id) => (id === 'B' ? 'Trả chìa' : undefined))).toBe('Trả chìa');
  });

  it('stays unknown rather than printing a raw element id', () => {
    expect(caseStepLabel(item({ steps: [visit('B', null)] }), () => undefined)).toBe('—');
    expect(caseStepLabel(item({}), () => undefined)).toBe('—');
  });
});

describe('caseChip', () => {
  it('lets a live clock mark only a running case as late', () => {
    expect(caseChip({ status: 'RUNNING' }, true)).toBe('late');
    expect(caseChip({ status: 'RUNNING' }, false)).toBe('running');
    expect(caseChip({ status: 'COMPLETED' }, true)).toBe('done');
    expect(caseChip({ status: 'ABORTED' }, false)).toBe('aborted');
    expect(caseChip({ status: 'UNKNOWN' }, false)).toBe('unknown');
  });
});
