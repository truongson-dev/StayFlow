import { describe, expect, it } from 'vitest';
import { checkoutChecklist } from './checklist';
const at = '2026-10-23T08:00:00Z';
describe('readonly operational checkout checklist', () => {
  it('does not fabricate an inspection step when the server does not require it', () => {
    expect(checkoutChecklist({ initiatedAt: at, inspectionRequired: false }).map((step) => step.id)).toEqual([
      'request',
      'key',
      'complete',
    ]);
  });
  it('never derives payment or later completion from recorded charges or completed inspection', () => {
    const receipt = { initiatedAt: at, inspectionRequired: true, inspectionCompletedAt: at, chargesRecordedAt: at };
    const steps = checkoutChecklist(receipt);
    expect(steps.filter((step) => step.at).map((step) => step.id)).toEqual(['request', 'inspection']);
    expect(steps.some((step) => /payment|charge|invoice/.test(step.id))).toBe(false);
  });
  it('does not mark an unknown native progress body as completed', () => {
    expect(
      checkoutChecklist({ initiatedAt: at })
        .filter((step) => step.at)
        .map((step) => step.id),
    ).toEqual(['request']);
  });
});
