import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { ContentActionCard, type ContentActionCardProps } from './content-action-card';
import { Text } from './typography';

const render = (
  disabled = false,
  appearance?: 'outline' | 'plain',
  presentation: Pick<ContentActionCardProps, 'density' | 'tone'> = {},
) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(ContentActionCard, {
        accessibilityLabel: 'Open request details',
        onPress: () => undefined,
        disabled,
        appearance,
        ...presentation,
        fill: true,
        testID: 'request',
        children: [
          createElement(Text, { key: 'summary' }, 'Request summary'),
          createElement(Text, { key: 'status' }, 'Pending'),
        ],
      }),
    ),
  );

describe('content action card semantics', () => {
  it('retains a touch target and named action with compact spacing and a subtle surface', () => {
    const markup = render(false, 'outline', { density: 'compact', tone: 'subtle' });
    expect(markup).toMatch(/<button[^>]*type="button"/);
    expect(markup).toContain('aria-label="Open request details"');
    expect(markup).toContain('Request summary');
    expect(markup).toContain('min-height:48px');
    expect(markup).toContain('padding-left:8px');
    expect(markup).toContain('padding-top:6px');
    expect(markup).not.toContain('aria-pressed');
  });
  it.each([undefined, 'plain'] as const)(
    'opens %s content as a named non-submit action without implying selection',
    (appearance) => {
      const markup = render(false, appearance);
      expect(markup).toMatch(/<button[^>]*type="button"/);
      expect(markup).toContain('aria-label="Open request details"');
      expect(markup).toContain('data-testid="request"');
      expect(markup).toContain('Request summary');
      expect(markup).toContain('Pending');
      expect(markup).not.toContain('aria-pressed');
      expect(markup).not.toContain('aria-selected');
      expect(markup.match(/<button\b/g)).toHaveLength(1);
    },
  );
  it.each([undefined, 'plain'] as const)(
    'retains readable %s content while exposing an unavailable action',
    (appearance) => {
      const markup = render(true, appearance);
      expect(markup.match(/<button[^>]*>/)?.[0]).toContain('aria-disabled="true"');
      expect(markup).toContain('Request summary');
    },
  );
});
