import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { MobileSubHeader } from './mobile-sub-header';
import { SoftPagination } from './soft-pagination';

const render = (child: ReactElement) => renderToStaticMarkup(createElement(UIProvider, null, child));
const noop = () => undefined;
const pagerProps = {
  previousLabel: 'Previous page',
  nextLabel: 'Next page',
  pageLabel: '1 / 3',
  previousDisabled: true,
  nextDisabled: false,
  onPrevious: noop,
  onNext: noop,
};

describe('shared navigation presentations', () => {
  it('exposes an explicitly requested guest heading and preserves supporting content', () => {
    const markup = render(
      createElement(MobileSubHeader, {
        presentation: 'guest',
        headingLevel: 1,
        title: 'Your stay',
        onBack: noop,
        subtitle: createElement('span', null, 'Room 101'),
        action: createElement('button', null, 'Help'),
      }),
    );
    expect(markup).toMatch(/role="heading"[^>]*aria-level="1"|aria-level="1"[^>]*role="heading"/);
    expect(markup).toContain('Your stay');
    expect(markup).toContain('Room 101');
    expect(markup).toContain('Help');
    expect(markup.match(/<button[^>]*>/)?.[0]).toContain('aria-label=');
  });

  it('keeps default titles without forced heading semantics and preserves disabled title actions', () => {
    const markup = render(
      createElement(MobileSubHeader, {
        title: 'Room 101',
        onTitlePress: noop,
        titleLabel: 'Choose room',
        busy: true,
      }),
    );
    expect(markup).not.toContain('role="heading"');
    expect(markup).toContain('aria-label="Choose room"');
    expect(markup.match(/<button[^>]*>/)?.[0]).toContain('aria-disabled="true"');
  });

  it('names icon pagination actions, exposes boundaries and announces the current page', () => {
    const markup = render(createElement(SoftPagination, { ...pagerProps, presentation: 'icons' }));
    const buttons = markup.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? [];
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toContain('aria-label="Previous page"');
    expect(buttons[0]).toContain('aria-disabled="true"');
    expect(buttons[1]).toContain('aria-label="Next page"');
    expect(buttons[1]).not.toContain('aria-disabled="true"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain('aria-atomic="true"');
    expect(markup).toContain('1 / 3');
    for (const button of buttons) expect(button.replace(/<[^>]*>/g, '')).toBe('');
  });

  it('retains visible navigation captions in the default text presentation', () => {
    const markup = render(createElement(SoftPagination, pagerProps));
    const text = markup.replace(/<[^>]*>/g, '');
    expect(text).toContain('Previous page');
    expect(text).toContain('Next page');
    expect(markup).not.toContain('role="status"');
  });
});
