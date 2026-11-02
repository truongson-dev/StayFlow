import { describe, expect, it } from 'vitest';
import {
  baselineDraft,
  draftHasChange,
  draftIsValid,
  standardChange,
  suggestedThreshold,
  thresholdChange,
} from './process-settings-draft';
import type { ProcessStandardRow } from './process-standard-rows';

const row = (patch: Partial<ProcessStandardRow> = {}): ProcessStandardRow => ({
  elementId: 'Task_A',
  label: 'Kiểm tra phòng',
  hasStandard: true,
  manual: false,
  seconds: 61,
  meanSeconds: 55,
  sampleCount: 32,
  thresholdSeconds: null,
  ...patch,
});

describe('process settings draft', () => {
  it('starts from what the step holds and has no change', () => {
    const draft = baselineDraft(row({ manual: true, seconds: 90.4, thresholdSeconds: 120 }));
    expect(draft).toEqual({ mode: 'MANUAL', standard: '90', threshold: '120' });
    expect(draftHasChange(draft, row({ manual: true, seconds: 90.4, thresholdSeconds: 120 }))).toBe(false);
  });

  it('turns an automatic standard manual, or a manual one back, only when it differs', () => {
    expect(standardChange({ mode: 'MANUAL', standard: '70', threshold: '' }, row())).toEqual({
      mode: 'MANUAL',
      manualSeconds: 70,
    });
    expect(standardChange({ mode: 'AUTO', standard: '', threshold: '' }, row({ manual: true }))).toEqual({
      mode: 'AUTO',
    });
    expect(standardChange({ mode: 'MANUAL', standard: '61', threshold: '' }, row({ manual: true }))).toBeNull();
    expect(standardChange({ mode: 'MANUAL', standard: '70', threshold: '' }, row({ hasStandard: false }))).toBeNull();
  });

  it('saves a mark only when it is a whole number of seconds that differs from the stored one', () => {
    expect(thresholdChange({ mode: 'AUTO', standard: '', threshold: '120' }, row())).toBe(120);
    expect(
      thresholdChange({ mode: 'AUTO', standard: '', threshold: '120' }, row({ thresholdSeconds: 120 })),
    ).toBeNull();
    expect(thresholdChange({ mode: 'AUTO', standard: '', threshold: '1.5' }, row())).toBeNull();
  });

  it('rejects an empty manual standard and an emptied mark that was set', () => {
    expect(draftIsValid({ mode: 'MANUAL', standard: '', threshold: '' }, row())).toBe(false);
    expect(draftIsValid({ mode: 'AUTO', standard: '', threshold: '' }, row({ thresholdSeconds: 90 }))).toBe(false);
    expect(draftIsValid({ mode: 'AUTO', standard: '', threshold: '' }, row())).toBe(true);
    expect(draftIsValid({ mode: 'MANUAL', standard: '86401', threshold: '' }, row())).toBe(false);
  });

  it('suggests the mean plus the extra allowed once enough cases were measured', () => {
    expect(suggestedThreshold(row(), '30', '10')).toBe(61);
    expect(suggestedThreshold(row(), '33', '10')).toBeNull();
    expect(suggestedThreshold(row(), '', '10')).toBeNull();
    expect(suggestedThreshold(row({ meanSeconds: null }), '5', '10')).toBeNull();
  });
});
