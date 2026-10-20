import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { NoticeCard } from './desktop-dashboard.web';
import { GroupedBarChart, type GroupedBarGroup } from './grouped-bar-chart.web';
import { Heatmap, heatLevel } from './heatmap.web';
import { MetricChart } from './metric-chart.web';

const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element));
const money = (value: number) => `${value} đ`;

describe('grouped bar chart', () => {
  const groups: GroupedBarGroup[] = [
    { key: 'w1', label: '1', detail: 'Tuần 1', values: { in: 30, out: 10 } },
    { key: 'w2', label: '2', detail: 'Tuần 2', values: { in: 15 } },
  ];
  const series = [
    { key: 'in', label: 'Tiền vào' },
    { key: 'out', label: 'Tiền ra' },
  ] as const;

  it('draws one bar per series on a shared zero-based axis and names every group', () => {
    const markup = render(
      createElement(GroupedBarChart, {
        label: 'Theo tuần',
        series,
        groups,
        formatValue: money,
        emptyMessage: 'Chưa có',
      }),
    );
    // 30 is the tallest bar on a 0..30 axis; 10 is a third of it; a missing series counts as zero, never as a gap.
    expect(markup).toContain('height:100%');
    expect(markup).toContain('height:33.33');
    expect(markup).toContain('height:50%');
    expect(markup).toContain('height:0%');
    expect(markup).toContain('title="Tuần 1"');
    expect(markup).toContain('>30 đ<');
    expect(markup).toContain('>Tiền ra<');
    expect(markup).not.toContain('position:absolute');
  });

  it('gives the figures as a table and a legend, and says so when there is nothing to draw', () => {
    const markup = render(
      createElement(GroupedBarChart, {
        label: 'Theo tuần',
        series,
        groups,
        formatValue: money,
        emptyMessage: 'Chưa có',
      }),
    );
    expect(markup).toContain('<caption>Theo tuần</caption>');
    expect(markup).toContain('<th scope="row">Tuần 2</th>');
    expect(markup).toContain('<td>0 đ</td>');
    const empty = render(
      createElement(GroupedBarChart, {
        label: 'Theo tuần',
        series,
        groups: [{ key: 'w1', label: '1', detail: 'Tuần 1', values: {} }],
        formatValue: money,
        emptyMessage: 'Chưa có',
      }),
    );
    expect(empty).toContain('Chưa có');
    expect(empty).not.toContain('<svg');
    expect(empty).not.toContain('data-series');
  });
});

describe('heatmap', () => {
  it('shades one step per fifteen points, from 1 to 6', () => {
    expect([0, 14, 15, 29, 30, 59, 60, 74, 75, 100].map(heatLevel)).toEqual([1, 1, 2, 2, 3, 4, 5, 5, 6, 6]);
  });

  it('writes the value in every cell and marks a day that could not be measured', () => {
    const markup = render(
      createElement(Heatmap, {
        label: 'Phòng kín',
        columns: ['T2', 'T3'],
        rows: [{ key: '2026-10', label: 'Tháng 10', cells: [80, null] }],
        formatValue: (value: number) => `${value}%`,
        unknownLabel: 'Chưa đo',
        lowLabel: 'Vắng',
        highLabel: 'Kín',
        emptyMessage: 'Chưa có',
      }),
    );
    expect(markup).toContain('data-level="6"');
    expect(markup).toContain('data-level="none"');
    expect(markup).toContain('>80%<');
    expect(markup).toContain('title="Tháng 10, T3: Chưa đo"');
    expect(markup).toContain('<th scope="row"');
    expect(markup).not.toContain('position:absolute');
  });

  it('shows the empty message when no cell has a value', () => {
    const markup = render(
      createElement(Heatmap, {
        label: 'Phòng kín',
        columns: ['T2'],
        rows: [{ key: '2026-10', label: 'Tháng 10', cells: [null] }],
        formatValue: (value: number) => `${value}%`,
        unknownLabel: 'Chưa đo',
        lowLabel: 'Vắng',
        highLabel: 'Kín',
        emptyMessage: 'Chưa có',
      }),
    );
    expect(markup).toContain('Chưa có');
    expect(markup).not.toContain('<table');
  });
});

describe('percent bars and notices', () => {
  it('keeps a bar as long as its percent says when the track stands for 100', () => {
    const markup = render(
      createElement(MetricChart, {
        label: 'Quốc tịch',
        mode: 'bars',
        scaleMax: 100,
        points: [{ key: 'vn', label: 'Việt Nam', value: 40 }],
        formatValue: (value: number) => `${value}%`,
        emptyMessage: 'Chưa có',
      }),
    );
    expect(markup).toContain('width="40"');
  });

  it('tints a notice by its tone and keeps the title and sentence', () => {
    const markup = render(
      createElement(NoticeCard, {
        title: 'Điều đáng chú ý',
        tone: 'alert',
        icon: createElement('i'),
        children: 'Tiền ra tăng 12%',
      }),
    );
    expect(markup).toContain('data-tone="alert"');
    expect(markup).toContain('Điều đáng chú ý');
    expect(markup).toContain('Tiền ra tăng 12%');
  });
});
