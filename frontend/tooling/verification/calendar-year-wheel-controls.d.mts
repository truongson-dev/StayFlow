import type { Locator, Page } from 'playwright';
export function wheelRow(wheel: Locator): Promise<number>;
export function wheelAtRest(wheel: Locator): Promise<void>;
export function chooseCalendarYear(
  page: Page,
  year: number,
  options?: { month?: number; onStep?: (step: 'years' | 'months') => Promise<void> | void },
): Promise<void>;
