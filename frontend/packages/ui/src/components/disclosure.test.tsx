import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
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
});
