import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { ChartCard, StatCard } from './desktop-dashboard.web';
import { HelpTip } from './help-tip';

const help = { meaning: 'Trung bình mỗi phòng bán được bao nhiêu tiền một đêm.', example: 'Ví dụ: 10 phòng-đêm.' };
const render = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(UIProvider, null, node));
const count = (markup: string, pattern: RegExp) => markup.match(pattern)?.length ?? 0;

describe('help tip', () => {
  it('is a real button with its own accessible name and shows nothing until opened', () => {
    const markup = render(createElement(HelpTip, { subject: 'ADR', help }));
    expect(markup).toContain('<button type="button"');
    expect(markup).toContain('aria-label="Giải thích: ADR"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).not.toContain('role="tooltip"');
    expect(markup).not.toContain(help.meaning);
  });

  it('sits beside the label of a plain tile', () => {
    const markup = render(
      createElement(StatCard, { label: 'Giá phòng bình quân (ADR)', value: '800.000 ₫', icon: null, help }),
    );
    expect(count(markup, /<button/g)).toBe(1);
    expect(markup).toContain('aria-label="Giải thích: Giá phòng bình quân (ADR)"');
  });

  it('keeps a tile that opens something one button with its own name, the "?" a separate button, never nested', () => {
    const markup = render(
      createElement(StatCard, {
        label: 'Việc buồng phòng chưa xong',
        value: 2,
        hint: 'Hôm nay',
        icon: null,
        help,
        onPress: () => undefined,
      }),
    );
    expect(count(markup, /<button/g)).toBe(2);
    const press = markup.match(/<button[^>]*aria-labelledby="([^"]+)"[^>]*><\/button>/);
    expect(press).not.toBeNull();
    const ids = press![1]!.split(' ');
    expect(ids).toHaveLength(3);
    for (const id of ids) expect(markup).toContain(`id="${id}"`);
    expect(markup).toMatch(/<button[^>]*aria-labelledby[^>]*><\/button>/);
    // The press button is empty: the other button is not inside it.
    expect(markup).not.toMatch(/<button[^>]*aria-labelledby[^>]*>[^<]*<(?!\/button)/);
  });

  it('adds no "?" when a tile has no explanation', () => {
    const markup = render(createElement(StatCard, { label: 'Phòng', value: 1, icon: null }));
    expect(markup).not.toContain('Giải thích');
  });

  it('puts the "?" after a chart title', () => {
    const markup = render(createElement(ChartCard, { title: 'Doanh thu theo ngày', help, children: 'chart' }));
    expect(markup.indexOf('Doanh thu theo ngày')).toBeLessThan(markup.indexOf('Giải thích: Doanh thu theo ngày'));
  });
});
