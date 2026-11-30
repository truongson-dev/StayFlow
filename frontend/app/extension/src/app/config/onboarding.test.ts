import { describe, expect, it } from 'vitest';
import { extensionOnboardingReady, extensionOnboardingSteps } from './onboarding';
import { readFileSync } from 'node:fs';

const fullAccess = {
  receiveGuests: true,
  readRooms: true,
  readTasks: true,
  assignTasks: true,
  checkoutProgress: true,
};
const tabs = ['reservation', 'dispatch', 'staff'] as const;
describe('Extension onboarding', () => {
  it('waits for the duty context before restoring a saved workflow step', () => {
    expect(extensionOnboardingReady({ requiresShift: true, dutyReady: false })).toBe(false);
    expect(extensionOnboardingReady({ requiresShift: true, dutyReady: true })).toBe(true);
    expect(extensionOnboardingReady({ requiresShift: false, dutyReady: false })).toBe(true);
  });

  it('teaches the full desk journey in ordered chapters without opening any write flow', () => {
    const steps = extensionOnboardingSteps(true, tabs, fullAccess);
    expect(steps.length).toBeGreaterThanOrEqual(15);
    expect([...new Set(steps.map((step) => step.chapter?.id))]).toEqual([
      'prepare',
      'arrivals',
      'work',
      'departure',
      'help',
    ]);
    expect(
      steps.every((step) => !step.destination || [...tabs, 'notifications', 'settings'].includes(step.destination)),
    ).toBe(true);
    expect(steps.find((step) => step.id === 'extension:room-selection')?.example?.note).toContain('không giữ phòng');
    expect(steps.find((step) => step.id === 'extension:confirm-qr')?.example?.note).toContain('Không phát hành QR');
  });

  it('does not advertise check-in, dispatch or checkout operations to a read-only reader', () => {
    const steps = extensionOnboardingSteps(false, ['reservation'], { readRooms: true });
    expect(steps.some((step) => /receive|guests|confirm-qr|assign|checkout|inspection/.test(step.id))).toBe(false);
    expect(steps.some((step) => step.destination === 'dispatch' || step.destination === 'notifications')).toBe(false);
    expect(steps.find((step) => step.id === 'extension:rooms')).toBeDefined();
  });

  it('supports checkout-only readers without offering unavailable inspection details', () => {
    const steps = extensionOnboardingSteps(true, ['dispatch'], { checkoutProgress: true });
    expect(steps.some((step) => step.id === 'extension:checkout')).toBe(true);
    expect(
      steps.some((step) => ['extension:inspection', 'extension:task-detail', 'extension:assign'].includes(step.id)),
    ).toBe(false);
    expect(steps.find((step) => step.id === 'extension:checkout-console')?.description).toContain(
      'được xử lý trong Console',
    );
  });

  it('points a receiver without room reads at the stays view and its Nhận khách entry', () => {
    const steps = extensionOnboardingSteps(false, ['reservation'], { receiveGuests: true });
    expect(steps.find((step) => step.id === 'extension:rooms')?.targetId).toBe('extension:reservation');
    expect(steps.some((step) => step.targetId === 'extension:room-search')).toBe(false);
    expect(steps.find((step) => step.id === 'extension:receive')?.targetId).toBe('extension:receive');
    expect(steps.some((step) => step.id === 'extension:register-qr')).toBe(false);
    expect(
      extensionOnboardingSteps(false, []).every((step) => !step.destination || step.destination === 'settings'),
    ).toBe(true);
  });

  it('translates chapter titles, instructions and illustrative data in both supported secondary languages', () => {
    const steps = extensionOnboardingSteps(true, tabs, fullAccess);
    const strings = steps
      .flatMap((step) => [
        step.title,
        step.description,
        step.chapter?.title,
        ...(step.example?.rows.flatMap((row) => [row.label, row.value]) ?? []),
        step.example?.note,
      ])
      .filter((value): value is string => Boolean(value && /[À-ỹ]/.test(value)));
    for (const value of strings) {
      for (const catalog of ['ui-messages.ts', 'ui-messages-ko.ts']) {
        const source = readFileSync(new URL(`../../shared/lib/${catalog}`, import.meta.url), 'utf8');
        expect(
          source.includes(`'${value}':`) ||
            source.includes(`${JSON.stringify(value)}:`) ||
            source.includes(`  ${value}:`),
          value,
        ).toBe(true);
      }
    }
  });
});
