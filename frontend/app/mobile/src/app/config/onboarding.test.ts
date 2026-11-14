import { expect, it, vi } from 'vitest';
vi.mock('../../shared/lib', () => ({ markText: (key: string) => key }));
import { mobileOnboardingSteps } from './onboarding';

const scope = { management: false, tasks: true, checkIn: false, notifications: true, voice: true, staff: true };

it('guides housekeeping through preparation, claim, evidence and handover in chapters', () => {
  const steps = mobileOnboardingSteps({ ...scope, canClaim: true, canComplete: true });
  expect(steps.length).toBeGreaterThanOrEqual(12);
  expect([...new Set(steps.map((step) => step.chapter?.id))]).toEqual(['prepare', 'receive', 'perform', 'coordinate']);
  expect(steps.map((step) => step.id)).toEqual(
    expect.arrayContaining([
      'mobile:task-claim',
      'mobile:task-note',
      'mobile:task-media',
      'mobile:task-complete',
      'mobile:shift-end',
    ]),
  );
  expect(steps.find((step) => step.id === 'mobile:task-note')?.description).toContain('lễ tân quyết định phí');
});

it('keeps reception camera and check-in actions as examples on safe read screens', () => {
  const steps = mobileOnboardingSteps({ ...scope, checkIn: true });
  expect(steps.filter((step) => step.chapter?.id === 'arrival')).toHaveLength(3);
  expect(steps.find((step) => step.id === 'mobile:arrival-handoff')?.description).toContain('máy tính');
  expect(steps.every((step) => ['home', 'tasks', 'staff', 'notifications', 'settings'].includes(step.screen))).toBe(
    true,
  );
  expect(steps.some((step) => step.id === 'mobile:task-claim')).toBe(false);
  expect(steps.find((step) => step.id === 'mobile:task-detail')?.example?.rows.length).toBeGreaterThan(0);
});

it('uses management destinations and includes dispatch only with effective permission', () => {
  const steps = mobileOnboardingSteps({ ...scope, management: true, checkIn: true, canAssign: true, staff: false });
  expect(steps.map((step) => step.id)).toEqual(
    expect.arrayContaining(['mobile:management', 'mobile:staff-duty', 'mobile:task-assign']),
  );
  expect(steps.some((step) => step.chapter?.id === 'arrival')).toBe(false);
  expect(steps.some((step) => step.id === 'mobile:shift' || step.id === 'mobile:shift-end')).toBe(false);
  expect(mobileOnboardingSteps({ ...scope, management: true }).some((step) => step.id === 'mobile:task-assign')).toBe(
    false,
  );
});

it('omits restricted capabilities while preserving account help', () => {
  const steps = mobileOnboardingSteps({
    management: false,
    tasks: false,
    checkIn: false,
    notifications: false,
    voice: false,
    staff: false,
  });
  expect(steps.map((step) => step.id)).toEqual(['mobile:workspace', 'mobile:settings']);
  expect(
    mobileOnboardingSteps(scope).some((step) =>
      ['mobile:task-note', 'mobile:task-media', 'mobile:task-complete'].includes(step.id),
    ),
  ).toBe(false);
});

it('never promises voice transmission without voice access', () => {
  const step = mobileOnboardingSteps(scope).find((step) => step.id === 'mobile:voice');
  expect(step?.description).not.toContain('giữ để nói');
  expect(
    mobileOnboardingSteps({ ...scope, canTalk: true }).find((step) => step.id === 'mobile:voice')?.description,
  ).toContain('giữ để nói');
});

it('has stable unique steps, valid chapters and measurable safe targets across permission combinations', () => {
  for (let mask = 0; mask < 512; mask++) {
    const steps = mobileOnboardingSteps({
      management: Boolean(mask & 1),
      tasks: Boolean(mask & 2),
      checkIn: Boolean(mask & 4),
      notifications: Boolean(mask & 8),
      voice: Boolean(mask & 16),
      canTalk: Boolean(mask & 32),
      staff: Boolean(mask & 64),
      canClaim: Boolean(mask & 128),
      canComplete: Boolean(mask & 256),
    });
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
    expect(steps.every((step) => step.chapter?.title && step.title && step.description)).toBe(true);
    const navTargets = [
      'mobile:home',
      'mobile:task-list',
      'mobile:staff-search',
      'mobile:tasks',
      'mobile:management',
      'mobile:notifications',
      'mobile:settings',
      'mobile:voice',
      'mobile:shift-control',
    ];
    expect(steps.every((step) => navTargets.includes(step.targetId ?? step.id))).toBe(true);
  }
});
