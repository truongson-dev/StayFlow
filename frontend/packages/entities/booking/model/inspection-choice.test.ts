import { expect, it } from 'vitest';
import { inspectionChoice } from './inspection-choice';

it('reads the desk choice from the workflow: nothing yet, sent, or skipped', () => {
  expect(inspectionChoice(undefined)).toBe('undecided');
  expect(inspectionChoice(null)).toBe('undecided');
  expect(inspectionChoice({ inspectionRequired: false })).toBe('undecided');
  expect(inspectionChoice({ inspectionRequired: false, inspectionSkippedAt: null })).toBe('undecided');
  expect(inspectionChoice({ inspectionRequired: true })).toBe('sent');
  expect(inspectionChoice({ inspectionRequired: false, inspectionSkippedAt: '2026-09-27T04:00:00Z' })).toBe('skipped');
});
