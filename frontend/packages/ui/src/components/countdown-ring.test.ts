import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CountdownRing, UIProvider, uiConfig } from '../index';

const render = (progress: number) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(CountdownRing, {
        remaining: '04:33',
        progress,
        label: 'còn lại',
        accessibleLabel: 'Ca còn 04:33',
      }),
    ),
  );

describe('CountdownRing', () => {
  it('announces the figure once and keeps the drawing and its text silent', () => {
    const markup = render(0.25);
    expect(markup).toContain('role="timer"');
    expect(markup).toContain('aria-label="Ca còn 04:33"');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).toContain('04:33');
    expect(markup).toContain('còn lại');
  });

  it('draws a track and an arc from the theme, never fixed colours', () => {
    const markup = render(0.25);
    expect(markup).toContain(`stroke="${uiConfig.themes.light.operationsTrackThemed.val}"`);
    expect(markup).toContain(`stroke="${uiConfig.themes.light.actionTextThemed.val}"`);
    expect(markup).toContain('stroke-linecap="round"');
    expect(markup).toContain('transform="rotate(-90 75 75)"');
  });

  it('draws no arc before anything is used, which a round cap would show as a dot', () => {
    const markup = render(0);
    expect(markup).toContain(`stroke="${uiConfig.themes.light.operationsTrackThemed.val}"`);
    expect(markup).not.toContain('stroke-linecap');
    expect(markup).not.toContain('stroke-dasharray');
  });

  it('sizes the text from the display style whose line height clears the glyphs', () => {
    expect(uiConfig.fonts.body.lineHeight.display).toBeGreaterThan(uiConfig.fonts.body.size.display);
  });
});
