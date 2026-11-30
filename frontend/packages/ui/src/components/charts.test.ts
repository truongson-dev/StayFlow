import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DonutChart, TrendChart, UIProvider, uiConfig } from '../index';
import { donutArcs, sharePercent, trendScale } from '../lib/chart-scene';

const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element));

describe('chart geometry', () => {
  it('fills the circumference in order, skips empty slices and chains the draw-in', () => {
    const arcs = donutArcs(
      [
        { key: 'a', value: 1 },
        { key: 'none', value: 0 },
        { key: 'b', value: 3 },
      ],
      100,
    );
    expect(arcs.map((arc) => [arc.key, arc.length, arc.offset])).toEqual([
      ['a', 25, 0],
      ['b', 75, 25],
    ]);
    expect(arcs[1]?.delay).toBe(200);
    expect(donutArcs([{ key: 'a', value: 0 }], 100)).toEqual([]);
  });

  it('rounds shares and scales the axis from the largest stacked total', () => {
    expect(sharePercent(1, 3)).toBe(33);
    expect(sharePercent(1, 0)).toBeNull();
    expect(trendScale([4, 8])).toEqual({ max: 8, ticks: [8, 6, 4, 2, 0] });
    expect(trendScale([]).max).toBe(1);
  });

  it('puts the axis on round steps (R6 Low)', () => {
    expect(trendScale([30, 12])).toEqual({ max: 30, ticks: [30, 20, 10, 0] });
    expect(trendScale([16_900_000]).ticks).toEqual([20_000_000, 15_000_000, 10_000_000, 5_000_000, 0]);
    expect(trendScale([12]).ticks).toEqual([15, 10, 5, 0]);
    expect(trendScale([1]).ticks).toEqual([1, 0]);
    expect(trendScale([97_375_000]).ticks).toEqual([100_000_000, 80_000_000, 60_000_000, 40_000_000, 20_000_000, 0]);
  });
});

describe('charts', () => {
  it('paints donut arcs with theme colors and lists count and share', () => {
    const markup = render(
      createElement(DonutChart, {
        slices: [
          { key: 'busy', label: 'Busy', value: 3, color: '$primary' },
          { key: 'free', label: 'Free', value: 1, color: '$desktopSuccessText' },
        ],
        total: 5,
        totalLabel: 'rooms',
      }),
    );
    expect(markup).toContain('aria-label="rooms: 5"');
    expect(markup).toContain(`stroke="${uiConfig.themes.light.primary.val}"`);
    expect(markup).toContain(`stroke="${uiConfig.themes.light.desktopSuccessText.val}"`);
    expect(markup).toContain('75%');
    expect(markup).toContain('25%');
  });

  it('shows the donut empty label and the trend empty state without inventing data', () => {
    expect(render(createElement(DonutChart, { slices: [], total: 0, totalLabel: 'rooms' }))).toContain(
      'Chưa có dữ liệu',
    );
    const empty = render(
      createElement(TrendChart, { label: 'Usage', series: [], points: [], emptyMessage: 'Appears later' }),
    );
    expect(empty).toContain('role="status"');
    expect(empty).toContain('Appears later');
  });

  it('describes each stacked bar by series and keeps missing values at zero', () => {
    const markup = render(
      createElement(TrendChart, {
        label: 'Usage',
        series: [
          { key: 'occupied', label: 'Occupied', color: '$primary' },
          { key: 'vacant', label: 'Vacant', color: '$desktopChartSurface' },
        ],
        points: [
          { key: 'mon', label: 'Mon', values: { occupied: 2, vacant: 6 } },
          { key: 'tue', label: 'Tue', values: { occupied: 4 } },
        ],
        emptyMessage: 'Appears later',
      }),
    );
    expect(markup).toContain('aria-label="Usage"');
    expect(markup).toContain('aria-label="Mon: Occupied 2, Vacant 6"');
    expect(markup).toContain('aria-label="Tue: Occupied 4, Vacant 0"');
    expect(markup).not.toContain('position:absolute');
  });

  it('formats axis ticks and bar values with the caller formatter', () => {
    const markup = render(
      createElement(TrendChart, {
        label: 'Revenue',
        series: [{ key: 'revenue', label: 'Revenue', color: '$primary' }],
        points: [{ key: 'mon', label: 'Mon', values: { revenue: 1_200_000 } }],
        emptyMessage: 'Appears later',
        formatValue: (amount: number) => `${amount / 1_000_000}M`,
      }),
    );
    expect(markup).toContain('aria-label="Mon: Revenue 1.2M"');
    expect(markup).toContain('>1.25M<');
    expect(markup).not.toContain('>1200000<');
  });
});
