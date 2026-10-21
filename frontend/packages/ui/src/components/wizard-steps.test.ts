import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '../provider';
import { WizardPanel, WizardSteps } from './desktop-patterns';

const steps = (animated: boolean) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(WizardSteps, { labels: ['Chọn phòng', 'Người ở', 'Tiền'], step: 2, animated, onChange: vi.fn() }),
    ),
  );

describe('wizard steps', () => {
  it('marks the current step and keeps every step reachable by name', () => {
    const markup = steps(true);
    expect(markup).toContain('aria-current="step"');
    for (const name of ['Chọn phòng', 'Người ở', 'Tiền']) expect(markup).toContain(name);
  });

  it('keeps the plain look for every screen that did not ask for motion', () => {
    expect(steps(false)).toContain('✓');
    expect(steps(true)).not.toContain('✓');
  });

  it('shows a step body with its content', () => {
    const markup = renderToStaticMarkup(
      createElement(UIProvider, null, createElement(WizardPanel, { step: 'room', direction: 1, children: 'Phòng' })),
    );
    expect(markup).toContain('Phòng');
  });
});
