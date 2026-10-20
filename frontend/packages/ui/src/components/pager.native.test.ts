import { createElement, type PropsWithChildren } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { pressed } = vi.hoisted(() => ({ pressed: new Map<string, () => void>() }));
vi.mock('tamagui', () => ({
  XStack: ({ children }: PropsWithChildren) => createElement('row', null, children),
  YStack: ({ children }: PropsWithChildren) => createElement('column', null, children),
}));
vi.mock('../icons', () => ({ ChevronLeft: () => null, ChevronRight: () => null }));
vi.mock('./typography', () => ({ Text: ({ children }: PropsWithChildren) => createElement('text', null, children) }));
vi.mock('./button', () => ({
  Button: ({
    children,
    accessibilityLabel,
    accessibilityState,
    onPress,
  }: PropsWithChildren<{
    accessibilityLabel: string;
    accessibilityState?: { selected?: boolean };
    onPress(): void;
  }>) => {
    pressed.set(accessibilityLabel, onPress);
    return createElement(
      'button',
      { 'aria-label': accessibilityLabel, 'aria-selected': accessibilityState?.selected },
      children,
    );
  },
}));

import { compactPageWindow, Pagination } from './pager.native';

const render = (props: Parameters<typeof Pagination>[0]) => renderToStaticMarkup(createElement(Pagination, props));
const shown = (page: number, pageCount: number) =>
  compactPageWindow(page, pageCount).map((item) => (item === 'gap' ? '…' : String(item + 1)));

describe('compactPageWindow', () => {
  it('shows every page when there are three or fewer', () => {
    expect(shown(0, 1)).toEqual(['1']);
    expect(shown(1, 3)).toEqual(['1', '2', '3']);
  });

  it('slides three pages around the current one and keeps a gap before the last page', () => {
    expect(shown(0, 9)).toEqual(['1', '2', '3', '…', '9']);
    expect(shown(4, 9)).toEqual(['4', '5', '6', '…', '9']);
    expect(shown(8, 9)).toEqual(['7', '8', '9']);
  });

  it('shows a last page next to the window without a gap', () => {
    expect(shown(0, 4)).toEqual(['1', '2', '3', '4']);
  });

  it('never hides a single page behind a gap', () => {
    expect(shown(0, 5)).toEqual(['1', '2', '3', '4', '5']);
    expect(shown(5, 9)).toEqual(['5', '6', '7', '8', '9']);
  });
});

describe('Pagination', () => {
  it('puts the row range above numbered pages and jumps to a pressed page', () => {
    const onPage = vi.fn();
    const markup = render({ page: 0, size: 20, total: 180, onPage });
    expect(markup).toMatch(/^<column><text>1–20 trong 180<\/text><row>/);
    expect(markup).toContain('<button aria-label="Trang 1" aria-selected="true"><text>1</text></button>');
    expect(markup).toContain('<text>…</text><button aria-label="Trang 9" aria-selected="false">');
    pressed.get('Trang 9')!();
    expect(onPage).toHaveBeenCalledWith(8);
  });

  it('keeps the compact page number for a server page that only knows whether a next page exists', () => {
    const markup = render({ page: 0, size: 20, hasNext: true, onPage: () => {} });
    expect(markup).toMatch(/^<row><text>Trang 1<\/text>/);
    expect(markup).not.toContain('…');
  });
});
