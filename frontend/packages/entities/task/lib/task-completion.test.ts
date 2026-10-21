import { expect, it } from 'vitest';
import { taskCompletedAt, taskCompletionNote } from './task-completion';

it('reads the note of the complete step only', () => {
  expect(
    taskCompletionNote([
      { action: 'created', details: { note: 'not a completion' } },
      { action: 'complete', details: { note: 'Vỡ ly ở minibar' } },
    ]),
  ).toBe('Vỡ ly ở minibar');
  expect(taskCompletionNote([{ action: 'complete', details: {} }])).toBeNull();
  expect(taskCompletionNote([])).toBeNull();
});

it('dates a completed task by its complete step, falling back to its last change (R7-android-22)', () => {
  const updatedAt = '2026-10-06T03:31:00+07:00';
  const steps = [
    { action: 'complete', occurredAt: '2026-10-06T03:30:00+07:00' },
    { action: 'claim', occurredAt: '2026-10-06T03:10:00+07:00' },
  ];
  expect(taskCompletedAt({ status: 'completed', updatedAt }, steps)).toBe('2026-10-06T03:30:00+07:00');
  expect(taskCompletedAt({ status: 'completed', updatedAt }, undefined)).toBe(updatedAt);
  expect(taskCompletedAt({ status: 'claimed', updatedAt }, steps)).toBeNull();
});
