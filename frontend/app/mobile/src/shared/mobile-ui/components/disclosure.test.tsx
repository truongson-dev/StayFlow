import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../theme';
import { Disclosure } from './disclosure';

describe('shared disclosure', () => {
  it('keeps collapsed content out of the reading order in framed and unboxed sections', () => {
    for (const appearance of ['default', 'unboxed'] as const) {
      const markup = renderToStaticMarkup(
        createElement(
          UIProvider,
          null,
          createElement(Disclosure, { title: 'Summary', appearance, children: 'Amounts' }),
        ),
      );
      expect(markup).toContain('aria-expanded="false"');
      expect(markup).not.toContain('role="region"');
      expect(markup).not.toContain('Amounts');
    }
  });

  it('connects an expanded trigger to its labelled region, including existing plain callers', () => {
    for (const props of [{}, { plain: true }, { appearance: 'unboxed' as const }]) {
      const markup = renderToStaticMarkup(
        createElement(
          UIProvider,
          null,
          createElement(Disclosure, { title: 'Summary', defaultOpen: true, children: 'Amounts', ...props }),
        ),
      );
      const controlledId = markup.match(/aria-controls="([^"]+)"/)?.[1];
      expect(controlledId).toBeDefined();
      expect(markup).toContain(`id="${controlledId}"`);
      expect(markup).toContain('aria-expanded="true"');
      expect(markup).toContain('role="region"');
      expect(markup).toContain('aria-label="Summary"');
      expect(markup).toContain('Amounts');
    }
  });

  it('renders an inverse disclosure title for dark branded surfaces', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(Disclosure, { title: 'Shift', appearance: 'unboxed', tone: 'inverse', children: 'Details' }),
      ),
    );

    expect(markup).toContain('var(--surfaceWhite)');
    expect(markup).toContain('font-weight:700');
  });

  it('supports custom titleFontWeight and titleFontSize', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(Disclosure, {
          title: 'Hiệu quả kinh doanh',
          appearance: 'unboxed',
          titleFontWeight: 'bold',
          titleFontSize: 15,
          children: 'Details',
        }),
      ),
    );

    expect(markup).toContain('font-weight:700');
    expect(markup).toContain('font-size:15px');
  });
});
