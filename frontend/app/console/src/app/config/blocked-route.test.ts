import { expect, it } from 'vitest';
import { blockedExit, blockedItemAt } from './blocked-route';

const menu = [
  { label: 'Tổng quan', path: '/hotel/dashboard', icon: 'dashboard' as const },
  { label: 'Thu chi', path: '/hotel/finance', icon: 'finance' as const, blockedReason: 'reason' },
  { label: 'Báo cáo', path: '/hotel/reports', icon: 'reports' as const, blockedReason: 'reason' },
];

it('finds the blocked item for its own screen and every page below it, never for an open one', () => {
  expect(blockedItemAt(menu, '/hotel/finance')?.label).toBe('Thu chi');
  expect(blockedItemAt(menu, '/hotel/finance/debts')?.label).toBe('Thu chi');
  expect(blockedItemAt(menu, '/hotel/reports')?.label).toBe('Báo cáo');
  expect(blockedItemAt(menu, '/hotel/dashboard')).toBeUndefined();
  expect(blockedItemAt(menu, '/hotel/financeX')).toBeUndefined();
  expect(blockedItemAt(menu, '/account')).toBeUndefined();
});

it('goes back to the page the person came from, else to the first usable screen', () => {
  expect(blockedExit('/hotel/bookings', menu, '/hotel/dashboard')).toEqual({ back: true });
  // A direct link or reload has no previous page inside the Console.
  expect(blockedExit(undefined, menu, '/hotel/dashboard')).toEqual({ replace: '/hotel/dashboard' });
  // Going back to another blocked screen would only repeat the notice.
  expect(blockedExit('/hotel/reports', menu, '/hotel/dashboard')).toEqual({ replace: '/hotel/dashboard' });
});
