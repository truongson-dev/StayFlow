import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { Tabs, type TabItem } from './desktop-patterns';

/** The strip's tabs, one markup string each, without the style sheet the renderer inlines. */
function renderTabs(items: readonly TabItem[], value: string): string[] {
  const markup = renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(Tabs, { items, value, onChange: () => undefined, label: 'Công việc' }),
    ),
  ).replace(/<style[\s\S]*?<\/style>/g, '');
  return markup.split(/(?=<button )/).slice(1);
}
const icon = (name: string) => createElement('i', { 'data-icon': name });
const text = (tab: string) => tab.replace(/<[^>]+>/g, '');

describe('a tab with a full label', () => {
  const tabs = renderTabs(
    [
      { value: 'a', label: 'Chờ nhận (3)' },
      { value: 'b', label: 'Đang xử lý', count: 2 },
    ],
    'b',
  );

  it('shows its label and count whether or not it is selected, and sets no label of its own', () => {
    expect(text(tabs[0]!)).toBe('Chờ nhận (3)');
    expect(text(tabs[1]!)).toBe('Đang xử lý2');
    for (const tab of tabs) expect(tab).not.toContain('aria-label');
  });

  it('marks the selected tab', () => {
    expect(tabs[0]).toContain('aria-selected="false"');
    expect(tabs[1]).toContain('aria-selected="true"');
  });
});

describe('a tab with a short name', () => {
  const items: TabItem[] = [
    { value: 'waiting', label: 'Chờ nhận (3)', short: 'Chờ nhận', count: 3, icon: icon('inbox') },
    { value: 'active', label: 'Đang xử lý (1)', short: 'Đang xử lý', count: 1, icon: icon('clock') },
    { value: 'completed', label: 'Đã hoàn thành (12)', short: 'Đã hoàn thành', count: 12, icon: icon('check') },
  ];

  it('shows only its icon and count until it is selected, so the row stays readable at standard size', () => {
    const tabs = renderTabs(items, 'active');
    expect(tabs[0]).toContain('data-icon="inbox"');
    expect(text(tabs[0]!)).toBe('3');
    expect(tabs[2]).toContain('data-icon="check"');
    expect(text(tabs[2]!)).toBe('12');
  });

  it('shows its short name between the icon and the count while it is selected', () => {
    const [, selected] = renderTabs(items, 'active');
    expect(selected).toContain('data-icon="clock"');
    expect(text(selected!)).toBe('Đang xử lý1');
    const content = selected!.slice(selected!.indexOf('>') + 1);
    expect(content.indexOf('data-icon="clock"')).toBeLessThan(content.indexOf('Đang xử lý'));
    expect(content.indexOf('Đang xử lý')).toBeLessThan(content.lastIndexOf('>1<'));
  });

  it('keeps the full label with its count as the accessible name of every tab, selected or not', () => {
    const tabs = renderTabs(items, 'completed');
    expect(tabs.map((tab) => /aria-label="([^"]*)"/.exec(tab)?.[1])).toEqual([
      'Chờ nhận (3)',
      'Đang xử lý (1)',
      'Đã hoàn thành (12)',
    ]);
  });

  it('shows the short name alone while the count is not known yet', () => {
    const [selected, other] = renderTabs(
      [
        { value: 'a', label: 'Chờ nhận', short: 'Chờ nhận', icon: icon('inbox') },
        { value: 'b', label: 'Đang xử lý', short: 'Đang xử lý', icon: icon('clock') },
      ],
      'a',
    );
    expect(text(selected!)).toBe('Chờ nhận');
    expect(text(other!)).toBe('');
    expect(other).toContain('data-icon="clock"');
  });
});
