import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { PagedText } from './paged-text.web';

describe('paged text server fallback', () => {
  it('renders complete source with its semantic label before browser measurements', () => {
    const source = 'Việt Nam 👨‍👩‍👧‍👦\n中文';
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(PagedText, {
          text: source,
          label: 'Mô tả',
          previousLabel: 'Trước',
          nextLabel: 'Sau',
        }),
      ),
    );
    expect(markup).toContain(source);
    expect(markup).toMatch(/<p[^>]*tabindex="-1"[^>]*aria-label="Mô tả"/);
    // The SSR fallback reserves no pager height. The client only exposes it
    // after measuring that the complete source needs multiple pages.
    expect(markup).toMatch(/role="navigation"[^>]*aria-hidden="true"/);
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-label="Trước"');
    expect(markup).toContain('aria-label="Sau"');
    expect(markup).not.toContain('aria-live="polite" aria-label="Mô tả"');
  });
});
