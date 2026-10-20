import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider, uiConfig } from './index';
import { LinkButton, LayoutButton, createMarketingUIConfig } from './components/marketing.web';

describe('web marketing presentation', () => {
  it('preserves native links and scoped layout without changing shared defaults', () => {
    const before = uiConfig.fonts.body.family;
    const config = createMarketingUIConfig();
    for (const theme of ['light', 'dark'] as const) {
      const html = renderToStaticMarkup(
        createElement(
          UIProvider,
          { config, theme },
          createElement(LinkButton, { href: '/dung-thu', className: 'cta-layout', intent: 'primary' }, 'Try'),
          createElement(LayoutButton, { className: 'hidden-on-desktop', disabled: true }, 'Unavailable'),
        ),
      );
      expect(html).toContain('href="/dung-thu"');
      expect(html).toContain('cta-layout');
      expect(html).toContain('hidden-on-desktop');
      expect(html).toContain('<fieldset disabled=');
    }
    expect(config.fonts.body.family).toContain('Inter');
    expect(uiConfig.fonts.body.family).toBe(before);
    expect(config.themes.light.primary.val).toBe('#186E88');
    expect(config.themes.dark.primary.val).toBe('#186E88');
    expect(uiConfig.themes.light.primary.val).toBe('#186E88');
    expect(uiConfig.themes.dark.primary.val).toBe('#186E88');
  });

  it('never underlines a button-shaped link, and leaves a plain link to the host styles', () => {
    // The generated stylesheet is shared by every render in the process, so read the class list of the anchor itself.
    const classes = (intent: 'outline' | 'primary' | 'link') =>
      renderToStaticMarkup(
        createElement(
          UIProvider,
          { config: createMarketingUIConfig(), theme: 'light' },
          createElement(LinkButton, { href: '/dung-thu', intent }, 'Try'),
        ),
      ).match(/<a [^>]*class="([^"]*)"/)?.[1];
    expect(classes('outline')).toContain('_td-none');
    expect(classes('primary')).toContain('_td-none');
    expect(classes('link')).not.toContain('_td-none');
  });

  it('wraps bare LayoutButton text so the control renders without text-node warnings', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const html = renderToStaticMarkup(
      createElement(
        UIProvider,
        { config: createMarketingUIConfig(), theme: 'light' },
        createElement(LayoutButton, { className: 'tab-layout' }, '1 tháng', createElement('small', null, 'badge')),
      ),
    );
    expect(html).toContain('<span>1 tháng</span>');
    expect(html).toContain('<small>badge</small>');
    expect(error.mock.calls.some(([message]) => String(message).includes('Unexpected text node'))).toBe(false);
    error.mockRestore();
  });
});
