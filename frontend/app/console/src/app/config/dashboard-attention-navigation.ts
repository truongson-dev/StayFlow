import { z } from 'zod';
import type { BookingAttention } from '@repo/entities/booking';
import { taskCategorySchema, taskStatusSchema, type Task } from '@repo/entities/task';

type DashboardAttention =
  | { kind: 'booking'; state: BookingAttention }
  | { kind: 'debt' }
  | { kind: 'stock'; date: string }
  | { kind: 'stock-report'; date: string }
  | { kind: 'task'; category?: 'house-keeping' | 'maintenance' };

export interface TaskListPreset {
  category?: Task['category'];
  status: TaskListStatus;
  search?: string;
  source?: 'guest' | 'internal' | 'system';
  ownerStaffId?: string;
  roomId?: string;
  createdFrom?: string;
  createdUntil?: string;
  overdue?: boolean;
}

export type TaskListStatus = Task['status'] | 'open' | 'history' | 'all';

function taskListStatus(value: string | undefined): TaskListStatus {
  if (!value) return 'open';
  if (value === 'open' || value === 'history' || value === 'all') return value;
  const parsed = taskStatusSchema.safeParse(value);
  return parsed.success ? parsed.data : 'open';
}

/** Task filters are ordinary URL state, so the destination behaves like every other filtered list. */
export function taskListPresetFromSearch(
  search: Pick<URLSearchParams, 'getAll'> | null,
  accommodationId: string,
): TaskListPreset {
  const hotels = search?.getAll('accommodationId') ?? [];
  if (!accommodationId || hotels.length !== 1 || hotels[0] !== accommodationId) return { status: 'open' };
  const categories = search?.getAll('category') ?? [];
  const statuses = search?.getAll('status') ?? [];
  const parsedCategory = categories.length === 1 ? taskCategorySchema.safeParse(categories[0]) : undefined;
  const category = parsedCategory?.success ? parsedCategory.data : undefined;
  const status = statuses.length <= 1 ? taskListStatus(statuses[0]) : 'open';
  const one = (key: string) => {
    const values = search?.getAll(key) ?? [];
    return values.length === 1 ? values[0] : undefined;
  };
  const sourceValue = one('source');
  const source =
    sourceValue === 'guest' || sourceValue === 'internal' || sourceValue === 'system' ? sourceValue : undefined;
  const from = one('from');
  const until = one('until');
  const validRange =
    Boolean(from && until) &&
    z.iso.date().safeParse(from).success &&
    z.iso.date().safeParse(until).success &&
    from! <= until!;
  const preset: TaskListPreset = {
    status,
    ...(category ? { category } : {}),
    ...(one('search')?.trim() ? { search: one('search')!.trim() } : {}),
    ...(source ? { source } : {}),
    ...(one('owner') ? { ownerStaffId: one('owner') } : {}),
    ...(one('room') ? { roomId: one('room') } : {}),
    ...(validRange ? { createdFrom: from!, createdUntil: until! } : {}),
    ...(one('overdue') === 'true' ? { overdue: true } : {}),
  };
  if (
    category ||
    statuses.length === 1 ||
    preset.search ||
    preset.source ||
    preset.ownerStaffId ||
    preset.roomId ||
    preset.createdFrom ||
    preset.createdUntil ||
    preset.overdue
  )
    return preset;

  // Keep links created by the first rollout working while browser history and bookmarks age out.
  const attention = search?.getAll('attention') ?? [];
  if (attention.length !== 1) return { status: 'open' };
  if (attention[0] === 'housekeeping-open') return { category: 'house-keeping', status: 'open' };
  if (attention[0] === 'maintenance-open') return { category: 'maintenance', status: 'open' };
  return { status: 'open' };
}

/** A presentation preset never selects or authorizes a hotel. The existing hotel-link guard owns that boundary. */
export function dashboardAttentionFromSearch(
  path: string,
  search: Pick<URLSearchParams, 'getAll'> | null,
  accommodationId: string,
): DashboardAttention | undefined {
  if (path === '/hotel/tasks') {
    const preset = taskListPresetFromSearch(search, accommodationId);
    if ((preset.category === 'house-keeping' || preset.category === 'maintenance') && preset.status === 'open')
      return { kind: 'task', category: preset.category };
  }
  const hotels = search?.getAll('accommodationId') ?? [];
  const values = search?.getAll('attention') ?? [];
  if (!accommodationId || hotels.length !== 1 || hotels[0] !== accommodationId || values.length !== 1) return undefined;
  const value = values[0];
  if (path === '/hotel/bookings' && (value === 'reserved' || value === 'arriving'))
    return { kind: 'booking', state: value === 'reserved' ? 'RESERVED' : 'ARRIVING' };
  if (path === '/hotel/finance/debts' && value === 'unsettled') return { kind: 'debt' };
  if (path === '/hotel/tasks' && (value === 'housekeeping-open' || value === 'maintenance-open'))
    return { kind: 'task', category: value === 'housekeeping-open' ? 'house-keeping' : 'maintenance' };
  if ((path === '/hotel/inventory' || path === '/hotel/reports') && value === 'low-stock') {
    const dates = search?.getAll('date') ?? [];
    // Missing/ambiguous dates must show the stock limitation, never silently open today's stock.
    const date = dates.length === 1 && z.iso.date().safeParse(dates[0]).success ? dates[0]! : '';
    return { kind: path === '/hotel/reports' ? 'stock-report' : 'stock', date };
  }
  return undefined;
}

/** Query-driven task pagination survives refresh/history; malformed values cannot issue an unbounded request. */
export function taskAttentionPage(search: Pick<URLSearchParams, 'getAll'> | null): number {
  const values = search?.getAll('page') ?? [];
  const value = values.length === 1 ? values[0]! : '0';
  return /^\d+$/.test(value) && Number(value) <= 100000 ? Number(value) : 0;
}

export function taskAttentionPath(accommodationId: string, preset: TaskListPreset, page = 0, taskId?: string): string {
  const query = new URLSearchParams({ accommodationId });
  if (preset.category) query.set('category', preset.category);
  if (preset.status !== 'open' || preset.category) query.set('status', preset.status);
  if (preset.search) query.set('search', preset.search);
  if (preset.source) query.set('source', preset.source);
  if (preset.ownerStaffId) query.set('owner', preset.ownerStaffId);
  if (preset.roomId) query.set('room', preset.roomId);
  if (preset.createdFrom) query.set('from', preset.createdFrom);
  if (preset.createdUntil) query.set('until', preset.createdUntil);
  if (preset.overdue) query.set('overdue', 'true');
  if (page) query.set('page', String(page));
  if (taskId) query.set('taskId', taskId);
  return '/hotel/tasks?' + query;
}
