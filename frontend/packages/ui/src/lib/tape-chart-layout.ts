import { daysBetween, isIsoDate, type IsoDate } from './calendar';

export interface TapeSpan {
  /** Stay nights run from `checkIn` up to, not including, `checkOut`. */
  checkIn: IsoDate;
  checkOut: IsoDate;
}

export type TapeBlock<T> =
  | { kind: 'day'; index: number }
  | {
      kind: 'segment';
      item: T;
      start: number;
      span: number;
      /** The stay continues before the first or after the last visible day. */
      continuesBefore: boolean;
      continuesAfter: boolean;
    }
  | {
      /** Several stays with no night in one room on day `start`, drawn as one day block. */
      kind: 'group';
      items: T[];
      start: number;
      /** The stays are also laid out one per lane below the block. */
      expanded: boolean;
    };

export interface TapeLaneOptions<T> {
  /** Lower ranks are placed first and so take the upper lanes; equal ranks keep date order. */
  rank?: (item: T) => number;
  /** Day indexes whose grouped same-day stays are expanded. */
  expanded?: ReadonlySet<number>;
}

type Entry<T> =
  | { kind: 'segment'; item: T; first: number; last: number; start: number; end: number; rank: number }
  | { kind: 'group'; items: T[]; start: number; end: number; rank: number; expanded: boolean };

/**
 * Lays stays out as flex rows of day cells and blocks over `days` columns starting at `from`.
 * A stay occupies its nights; one with no night (day use, or in and out the same day) still occupies its day.
 * Two or more such stays of one day fold into one `group` block, so a busy day-use room keeps one lane instead
 * of a lane per stay (protel: day use does not take the room's night); an expanded day also lists them one per lane.
 * Overlapping stays go to further lanes so none is hidden, lower `rank` first. At least one lane is returned.
 */
export function tapeLanes<T extends TapeSpan>(
  items: readonly T[],
  from: IsoDate,
  days: number,
  options: TapeLaneOptions<T> = {},
): TapeBlock<T>[][] {
  const rank = options.rank ?? (() => 0);
  const stays = items
    .filter((item) => isIsoDate(item.checkIn) && isIsoDate(item.checkOut))
    .map((item) => {
      const first = daysBetween(from, item.checkIn);
      const nights = daysBetween(item.checkIn, item.checkOut);
      const last = first + Math.max(nights, 1);
      return { item, first, last, start: Math.max(0, first), end: Math.min(days, last), sameDay: nights <= 0 };
    })
    .filter((entry) => entry.end > entry.start);
  const segment = (entry: (typeof stays)[number]): Entry<T> => ({
    kind: 'segment',
    item: entry.item,
    first: entry.first,
    last: entry.last,
    start: entry.start,
    end: entry.end,
    rank: rank(entry.item),
  });
  const sameDay = new Map<number, typeof stays>();
  const entries: Entry<T>[] = [];
  for (const entry of stays) {
    if (entry.sameDay) sameDay.set(entry.start, [...(sameDay.get(entry.start) ?? []), entry]);
    else entries.push(segment(entry));
  }
  for (const [day, members] of sameDay) {
    if (members.length === 1) {
      entries.push(segment(members[0]!));
      continue;
    }
    const ranked = [...members].sort((a, b) => rank(a.item) - rank(b.item));
    const expanded = options.expanded?.has(day) ?? false;
    const groupRank = rank(ranked[0]!.item);
    entries.push({
      kind: 'group',
      items: ranked.map((entry) => entry.item),
      start: day,
      end: day + 1,
      rank: groupRank,
      expanded,
    });
    if (expanded) entries.push(...ranked.map(segment));
  }
  // A stable sort: an expanded group's block stays above its own stays.
  entries.sort((a, b) => a.rank - b.rank || a.start - b.start || b.end - b.start - (a.end - a.start));
  const lanes: Entry<T>[][] = [];
  for (const entry of entries) {
    const lane = lanes.find((candidate) =>
      candidate.every((other) => other.end <= entry.start || other.start >= entry.end),
    );
    if (lane) lane.push(entry);
    else lanes.push([entry]);
  }
  if (lanes.length === 0) lanes.push([]);
  return lanes.map((lane) => {
    const blocks: TapeBlock<T>[] = [];
    let cursor = 0;
    for (const entry of [...lane].sort((a, b) => a.start - b.start)) {
      for (; cursor < entry.start; cursor += 1) blocks.push({ kind: 'day', index: cursor });
      blocks.push(
        entry.kind === 'group'
          ? { kind: 'group', items: entry.items, start: entry.start, expanded: entry.expanded }
          : {
              kind: 'segment',
              item: entry.item,
              start: entry.start,
              span: entry.end - entry.start,
              continuesBefore: entry.first < 0,
              continuesAfter: entry.last > days,
            },
      );
      cursor = entry.end;
    }
    for (; cursor < days; cursor += 1) blocks.push({ kind: 'day', index: cursor });
    return blocks;
  });
}
