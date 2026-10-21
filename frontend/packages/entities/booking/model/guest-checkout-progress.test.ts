import { describe, expect, it } from 'vitest';
import type { GuestCheckoutStatus } from '../api/guest-checkout-query';
import { guestCheckoutProgressSteps } from './guest-checkout-progress';

const at = '2026-10-14T03:00:00Z';
const receipt: GuestCheckoutStatus = {
  initiatedAt: at,
  triggerSource: 'GUEST',
  progress: {
    scope: 'BOOKING',
    inspectionRequired: true,
    inspectionCompletedAt: null,
    chargesRecordedAt: null,
    invoicePrintedAt: null,
    keyReturnedAt: null,
    finalizedAt: null,
  },
};
describe('guest checkout milestones', () => {
  it('does not invent workflow stages for older receipts', () => {
    expect(guestCheckoutProgressSteps({ initiatedAt: at, triggerSource: 'GUEST' })).toEqual([
      { id: 'requested', state: 'complete', completedAt: at },
    ]);
  });
  it('waits on a real inspection once reception sent the rooms, and shows none before or after a skip', () => {
    expect(guestCheckoutProgressSteps(receipt).find((step) => step.state === 'current')?.id).toBe('inspection');
    const steps = guestCheckoutProgressSteps({
      ...receipt,
      progress: { ...receipt.progress!, inspectionRequired: false },
    });
    expect(steps.map((step) => step.id)).toEqual(['requested', 'charges', 'key', 'completed']);
    expect(steps.find((step) => step.state === 'current')?.id).toBe('charges');
  });
  it('does not require invoice printing or infer payment from recorded charges', () => {
    const steps = guestCheckoutProgressSteps({
      ...receipt,
      progress: {
        ...receipt.progress!,
        inspectionCompletedAt: at,
        chargesRecordedAt: at,
      },
    });
    expect(steps.find((step) => step.state === 'current')?.id).toBe('key');
    expect(steps.some((step) => ['invoice', 'payment'].includes(step.id))).toBe(false);
    expect(steps.at(-1)?.state).toBe('pending');
  });
  it('keeps room-only checkout free of unsupported charges and key steps', () => {
    const steps = guestCheckoutProgressSteps({
      ...receipt,
      progress: {
        ...receipt.progress!,
        scope: 'ROOM',
        inspectionCompletedAt: at,
      },
    });
    expect(steps.map((step) => step.id)).toEqual(['requested', 'inspection', 'reception', 'completed']);
    expect(steps.find((step) => step.state === 'current')?.id).toBe('reception');
  });
  it('has no active animation after all recorded milestones complete', () => {
    const steps = guestCheckoutProgressSteps({
      ...receipt,
      progress: {
        ...receipt.progress!,
        inspectionCompletedAt: at,
        chargesRecordedAt: at,
        keyReturnedAt: at,
        finalizedAt: at,
      },
    });
    expect(steps.every((step) => step.state === 'complete')).toBe(true);
  });
});
