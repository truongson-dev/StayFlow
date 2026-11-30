import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { SelectionCard } from './selection-card';

const render = (selected: boolean, disabled = false) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(SelectionCard, {
        label: 'Choice',
        description: 'Supporting information',
        detail: 'Additional detail',
        accessibilityLabel: 'Choice availability',
        selected,
        disabled,
        onSelect: () => undefined,
      }),
    ),
  );

describe('selection card accessibility', () => {
  it('exposes a deliberate action and selected state without submitting an enclosing form', () => {
    const markup = render(true);
    expect(markup).toMatch(/<button[^>]*type="button"/);
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('aria-label="Choice availability"');
    expect(markup).toContain('Supporting information');
    expect(markup).toContain('Additional detail');
  });
  it('keeps unavailable option details readable while exposing the disabled unselected state', () => {
    const markup = render(false, true);
    expect(markup.match(/<button[^>]*>/)?.[0]).toContain('aria-disabled="true"');
    expect(markup).toContain('aria-pressed="false"');
    expect(markup).toContain('Supporting information');
    expect(markup).toContain('Additional detail');
  });
});
