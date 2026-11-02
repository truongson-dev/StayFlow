/**
 * Drill into existing Console sections only; no target is offered without permission to read it. Stays, debts and
 * stock are native-only tabs: an external-PMS hotel only sees them explained, so its tiles do not lead there.
 * `taskConsole` is the Console's own task-workspace gate (Owner, manager, receptionist); task workers who can read
 * tasks use the Staff app, so their tiles stay counts instead of a link the Console would redirect away from.
 */
export function attentionDestination(
  key: string,
  can: (permission: string) => boolean,
  nativePms: boolean,
  context?: { accommodationId: string; date: string; today: string; taskConsole: boolean },
): string | undefined {
  if (key === 'DEPARTING' && nativePms && can('reservation.reservation.read'))
    return '/hotel/reservations?status=due-out';
  if (key === 'OVERDUE' && nativePms && can('reservation.reservation.read'))
    return '/hotel/reservations?status=overdue';
  if (!context?.accommodationId) return undefined;
  const destination = (path: string, attention: string, date?: string) =>
    `${path}?${new URLSearchParams({ attention, accommodationId: context.accommodationId, ...(date ? { date } : {}) })}`;
  if (['RESERVED', 'ARRIVING'].includes(key) && can('booking.booking.read'))
    return destination('/hotel/bookings', key === 'RESERVED' ? 'reserved' : 'arriving');
  if (key === 'DEBTS_UNSETTLED' && nativePms && can('finance.debt.read'))
    return destination('/hotel/finance/debts', 'unsettled');
  if (key === 'STOCK_LOW' && nativePms) {
    if (can('inventory.item.read') && context.date === context.today)
      return destination('/hotel/inventory', 'low-stock', context.date);
    if (can('reporting.report.read') && context.date < context.today)
      return destination('/hotel/reports', 'low-stock', context.date);
  }
  if (context.taskConsole && can('task.task.read')) {
    const taskDestination = (category: 'house-keeping' | 'maintenance') =>
      `/hotel/tasks?${new URLSearchParams({
        accommodationId: context.accommodationId,
        category,
        status: 'open',
      })}`;
    if (key === 'HOUSEKEEPING_OPEN') return taskDestination('house-keeping');
    if (key === 'MAINTENANCE_OPEN') return taskDestination('maintenance');
  }
  return undefined;
}
