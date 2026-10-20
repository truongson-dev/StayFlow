import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TapeChart, UIProvider, type TapeChartSegment } from '../index';
import { tapeLanes } from '../lib/tape-chart-layout';

const toneLabels = {
  tentative: 'Giữ chỗ',
  upcoming: 'Đã xác nhận',
  active: 'Đang ở',
  finished: 'Đã trả phòng',
  blocked: 'Bảo trì',
};

const stay = (id: string, checkIn: string, checkOut: string, tone: TapeChartSegment['tone'] = 'upcoming') => ({
  id,
  label: `Guest ${id}`,
  detail: `BK-${id}`,
  checkIn,
  checkOut,
  tone,
});
const shape = (lanes: ReturnType<typeof tapeLanes<ReturnType<typeof stay>>>) =>
  lanes.map((lane) =>
    lane.map((block) =>
      block.kind === 'day'
        ? block.index
        : block.kind === 'group'
          ? `[${block.items.map((item) => item.id).join(',')}]${block.expanded ? '+' : ''}`
          : `${block.item.id}:${block.span}`,
    ),
  );
const departedLast = (item: ReturnType<typeof stay>) => (item.tone === 'finished' ? 1 : 0);

describe('tape chart layout', () => {
  it('fills a row with day cells around stays that cover their nights', () => {
    expect(shape(tapeLanes([stay('a', '2026-09-02', '2026-09-04')], '2026-09-01', 5))).toEqual([[0, 'a:2', 3, 4]]);
    expect(shape(tapeLanes([], '2026-09-01', 3))).toEqual([[0, 1, 2]]);
  });

  it('clips stays to the window and marks the cut edges', () => {
    const [lane] = tapeLanes([stay('a', '2026-08-28', '2026-09-10')], '2026-09-01', 3);
    expect(lane).toEqual([
      expect.objectContaining({ kind: 'segment', start: 0, span: 3, continuesBefore: true, continuesAfter: true }),
    ]);
    expect(shape(tapeLanes([stay('gone', '2026-08-01', '2026-08-05')], '2026-09-01', 3))).toEqual([[0, 1, 2]]);
  });

  it('lets back-to-back stays share a lane and moves overlaps to another lane', () => {
    const lanes = tapeLanes(
      [
        stay('a', '2026-09-01', '2026-09-03'),
        stay('b', '2026-09-03', '2026-09-04'),
        stay('c', '2026-09-02', '2026-09-04'),
      ],
      '2026-09-01',
      4,
    );
    expect(shape(lanes)).toEqual([
      ['a:2', 'b:1', 3],
      [0, 'c:2', 3],
    ]);
  });

  it('keeps a same-day stay visible and ignores malformed dates', () => {
    expect(shape(tapeLanes([stay('day', '2026-09-02', '2026-09-02')], '2026-09-01', 3))).toEqual([[0, 'day:1', 2]]);
    expect(shape(tapeLanes([stay('bad', '2026-09-31', '2026-10-02')], '2026-09-01', 2))).toEqual([[0, 1]]);
  });
});

describe('tape chart same-day stays and lane order (C02)', () => {
  // Room 105 on 4 October: in house for two nights, three stays in and out that day and a departed night before.
  const busy = [
    stay('in', '2026-10-04', '2026-10-06', 'active'),
    stay('d1', '2026-10-04', '2026-10-04', 'finished'),
    stay('d2', '2026-10-04', '2026-10-04', 'finished'),
    stay('d3', '2026-10-04', '2026-10-04', 'upcoming'),
    stay('night', '2026-10-03', '2026-10-04', 'finished'),
  ];

  it('folds a day of stays without a night into one block instead of a lane each', () => {
    expect(shape(tapeLanes(busy, '2026-10-03', 4, { rank: departedLast }))).toEqual([
      ['night:1', 'in:2', 3],
      [0, '[d3,d1,d2]', 2, 3],
    ]);
  });

  it('keeps a single same-day stay as its own one-day bar', () => {
    expect(shape(tapeLanes([stay('day', '2026-10-04', '2026-10-04')], '2026-10-03', 3))).toEqual([[0, 'day:1', 2]]);
  });

  it('lists an expanded day one stay per lane under its block', () => {
    expect(shape(tapeLanes(busy, '2026-10-03', 4, { rank: departedLast, expanded: new Set([1]) }))).toEqual([
      ['night:1', 'in:2', 3],
      [0, '[d3,d1,d2]+', 2, 3],
      [0, 'd3:1', 2, 3],
      [0, 'd1:1', 2, 3],
      [0, 'd2:1', 2, 3],
    ]);
  });

  it('gives live stays the upper lanes before departed ones', () => {
    const lanes = tapeLanes(
      [stay('gone', '2026-10-01', '2026-10-04', 'finished'), stay('here', '2026-10-02', '2026-10-05', 'active')],
      '2026-10-01',
      5,
      { rank: departedLast },
    );
    expect(shape(lanes)).toEqual([
      [0, 'here:3', 4],
      ['gone:3', 3, 4],
    ]);
  });
});

describe('TapeChart', () => {
  const rooms = [
    { id: 'r101', code: '101', typeLabel: 'Deluxe', segments: [stay('a', '2026-09-02', '2026-09-04', 'active')] },
    { id: 'r102', code: '102', segments: [] },
  ];

  it('labels rooms, days, stays and the unassigned group', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(TapeChart, {
          label: 'Room chart',
          toneLabels,
          from: '2026-09-01',
          days: 4,
          rooms,
          unassigned: [stay('u', '2026-09-01', '2026-09-02', 'tentative')],
          unassignedLabel: 'No room yet',
          today: '2026-09-01',
          locale: 'en-GB',
          onSegmentPress: () => {},
          onCellPress: () => {},
        }),
      ),
    );
    expect(markup).toContain('aria-label="Room chart"');
    expect(markup).toContain('Deluxe');
    expect(markup).toContain('No room yet');
    // The accessible name carries the code too, so a cut bar is still read in full (C07).
    expect(markup).toContain('aria-label="Guest a · BK-a, Đang ở: 02/09/2026 – 04/09/2026"');
    expect(markup).toContain('aria-label="Guest u · BK-u, Giữ chỗ: 01/09/2026 – 02/09/2026"');
    expect(markup).toContain('aria-label="102, Tuesday, 1 September 2026"');
    // Unassigned rows have no room to book into, so their empty days are not buttons.
    expect(markup).not.toContain('aria-label="No room yet, ');
    for (const status of ['Giữ chỗ', 'Đã xác nhận', 'Đang ở', 'Đã trả phòng']) expect(markup).toContain(status);
    expect(markup).not.toContain('position:absolute');
  });

  it('shows the unassigned group only while a stay of it is drawn in the window', () => {
    const chart = (unassigned: ReturnType<typeof stay>[]) =>
      renderToStaticMarkup(
        createElement(
          UIProvider,
          null,
          createElement(TapeChart, {
            label: 'Room chart',
            toneLabels,
            from: '2026-09-02',
            days: 3,
            rooms,
            unassigned,
            unassignedLabel: 'No room yet',
            today: '2026-09-02',
            locale: 'en-GB',
            onSegmentPress: () => {},
            onCellPress: () => {},
          }),
        ),
      );
    // Its only night is 1 September: the stay leaves on the window's first morning, so nothing is drawn and no row shows.
    expect(chart([stay('left', '2026-09-01', '2026-09-02')])).not.toContain('No room yet');
    expect(chart([stay('later', '2026-09-05', '2026-09-06')])).not.toContain('No room yet');
    expect(chart([])).not.toContain('No room yet');
    const drawn = chart([stay('left', '2026-09-01', '2026-09-02'), stay('night', '2026-09-03', '2026-09-04')]);
    expect(drawn).toContain('No room yet');
    expect(drawn).toContain('Guest night');
    expect(drawn).not.toContain('Guest left');
  });

  it('draws an out-of-order block on its room above the stays and lists it in the legend (R5-20)', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(TapeChart, {
          label: 'Room chart',
          toneLabels,
          from: '2026-09-01',
          days: 4,
          rooms: [
            { id: 'r110', code: '110', segments: [], outOfOrder: [{ from: '2026-08-28', detail: 'Leaking pipe' }] },
            { id: 'r111', code: '111', segments: [], outOfOrder: [{ from: '2026-09-02', to: '2026-09-03' }] },
          ],
          today: '2026-09-01',
          locale: 'en-GB',
          onSegmentPress: () => {},
        }),
      ),
    );
    // Open-ended: runs from before the window and past it, read as "from".
    expect(markup).toContain('aria-label="Bảo trì · Leaking pipe, Bảo trì: Từ 28/08/2026"');
    expect(markup).toContain('aria-label="Bảo trì, Bảo trì: 02/09/2026 – 03/09/2026"');
    // A block has no booking to open: it is an image, never a button.
    expect(markup).not.toContain('<button aria-label="Bảo trì');
    expect(markup).not.toContain('position:absolute');
  });

  it('mutes departed stays and missing names and folds a busy day into one expandable block', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(TapeChart, {
          label: 'Room chart',
          toneLabels,
          from: '2026-10-03',
          days: 4,
          rooms: [
            {
              id: 'r105',
              code: '105',
              segments: [
                { ...stay('in', '2026-10-04', '2026-10-06', 'active'), note: 'Booker' },
                stay('d1', '2026-10-04', '2026-10-04', 'finished'),
                stay('d2', '2026-10-04', '2026-10-04', 'finished'),
                { ...stay('anon', '2026-10-03', '2026-10-04', 'finished'), label: 'Data deleted', unnamed: true },
              ],
            },
          ],
          locale: 'en-GB',
          onSegmentPress: () => {},
        }),
      ),
    );
    expect(markup).toContain('aria-label="Guest in · Booker · BK-in, Đang ở: 04/10/2026 – 06/10/2026"');
    expect(markup).toContain('2 lượt');
    expect(markup).toContain('BK-d1, BK-d2');
    expect(markup).toContain(
      'aria-label="2 lượt trong ngày 04/10/2026: Guest d1 · BK-d1, Đã trả phòng: 04/10/2026 – 04/10/2026; Guest d2',
    );
    expect(markup).toMatch(/aria-label="2 lượt[^"]*" aria-expanded="false"/);
    // Only the folded day is a disclosure; a stay's bar is not.
    expect(markup).not.toMatch(/aria-label="Guest in[^"]*" aria-expanded/);
    expect(markup).toMatch(/_fst-italic[^>]*>Data deleted</);
    expect(markup).not.toContain('position:absolute');
  });

  it('renders stays and empty days as plain views without press handlers', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(TapeChart, {
          label: 'Room chart',
          from: '2026-09-01',
          days: 4,
          rooms,
          toneLabels: { ...toneLabels, active: 'In house' },
          locale: 'en-GB',
        }),
      ),
    );
    expect(markup).not.toContain('<button');
    expect(markup).toContain('In house');
  });

  it('keeps restricted segments readable when other segments have an opener', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(TapeChart, {
          label: 'Room chart',
          toneLabels,
          from: '2026-09-01',
          days: 4,
          rooms: [
            {
              id: 'r101',
              code: '101',
              segments: [
                { ...stay('restricted', '2026-09-01', '2026-09-02'), readOnly: true },
                stay('visible', '2026-09-02', '2026-09-04'),
              ],
            },
          ],
          onSegmentPress: () => undefined,
        }),
      ),
    );
    const restricted = /<[^>]+aria-label="Guest restricted[^>]*>/.exec(markup)?.[0];
    expect(restricted).toContain('role="img"');
    expect(markup).toMatch(/<button[^>]+aria-label="Guest visible/);
    expect(markup).not.toMatch(/<button[^>]+aria-label="Guest restricted/);
  });
});

it('keeps an important stay notice visible in compact bars and retains the full accessible booking code', () => {
  const html = renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(TapeChart, {
        label: 'Calendar',
        toneLabels,
        from: '2026-10-21',
        days: 7,
        compact: true,
        rooms: [
          {
            id: 'room',
            code: '101',
            segments: [{ ...stay('late', '2026-10-20', '2026-10-24', 'active'), attention: 'Overdue checkout' }],
          },
        ],
      }),
    ),
  );
  expect(html).toContain('Overdue checkout');
  expect(html).toContain('BK-late');
});
