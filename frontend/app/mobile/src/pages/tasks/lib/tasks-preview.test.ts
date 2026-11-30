import { taskSchema } from '@repo/entities/task';
import { describe, expect, it } from 'vitest';
import { developmentTasks } from '../../../shared/development-preview';

describe('development tasks preview', () => {
  it('provides valid tasks satisfying taskSchema', () => {
    const tasks = developmentTasks('dev-hotel-a');
    expect(tasks.length).toBeGreaterThanOrEqual(10);

    for (const task of tasks) {
      expect(() => taskSchema.parse(task)).not.toThrow();
    }
  });

  it('contains tasks for all key operational categories during peak season', () => {
    const tasks = developmentTasks('dev-hotel-a');
    const categories = new Set(tasks.map((task) => task.category));

    expect(categories.has('house-keeping')).toBe(true);
    expect(categories.has('maintenance')).toBe(true);
    expect(categories.has('supplies')).toBe(true);
    expect(categories.has('serving')).toBe(true);
    expect(categories.has('complaint')).toBe(true);
  });
});
