vi.mock('@/shared/ui', () => ({ ConsoleDataView: 'DataView' }));
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ManagedReservation } from '@repo/entities/reservation';
vi.mock('@di/ui', () => ({ Button: 'Button', StatusPill: 'StatusPill', Text: 'Text', YStack: 'YStack' }));
vi.mock('@di/ui/data-workspace.web', () => ({ DataView: 'DataView' }));
vi.mock('@di/ui/desktop.web', () => ({ Pagination: 'Pagination', usePagination: (rows: unknown[]) => ({ rows }) }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (key: string) => key, intl: 'en-GB' }) }));
vi.mock('@/shared/lib', () => ({ formatDateTime: (value: string) => value }));
import { ReservationList } from './reservation-list';
const planned = '2026-10-26T12:00:00Z';
const actual = '2026-10-25T01:26:00Z';
const stay = { id: 'stay', checkOut: planned, checkedOutAt: actual } as ManagedReservation;
type Node = {
  type: unknown;
  props: {
    children?: unknown;
    table?: { columns: { key: string; title: string; render: (stay: ManagedReservation) => string }[] };
  };
};
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
beforeEach(() => vi.stubGlobal('React', React));
afterEach(() => vi.unstubAllGlobals());
it.each([true, false])('matches the departure column label to history=%s without changing its timestamp', (history) => {
  const table = nodes(
    ReservationList({
      rows: [stay],
      timeZone: 'Asia/Ho_Chi_Minh',
      can: () => false,
      filtered: false,
      history,
      onOpen: vi.fn(),
    }),
  ).find((node) => node.type === 'DataView')!.props.table!;
  const departure = table.columns.find((column) => column.key === 'departure')!;
  expect(departure.title).toBe(history ? 'Đã trả phòng lúc' : 'Trả phòng dự kiến');
  expect(departure.render(stay)).toBe(actual);
  expect(departure.render({ ...stay, checkedOutAt: null })).toBe(planned);
});
