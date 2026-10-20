import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { LayoutGrid, ListChecks } from '../icons';
import { OverlayControlContext } from '../presentation-context';
import { ControlDensityProvider } from './control-density';
import { ViewSwitcher } from './view-switcher.web';
import { DataWorkspace } from './data-workspace.web';

const render = (children: ReactNode) => renderToStaticMarkup(createElement(UIProvider, null, children));
const switcher = (iconOnly: boolean, disabled = false) =>
  createElement(ViewSwitcher, {
    label: 'View',
    value: 'grid',
    disabled,
    options: [
      { value: 'grid', label: 'Room grid', ...(iconOnly ? { icon: LayoutGrid } : {}) },
      { value: 'list', label: 'List of rooms', ...(iconOnly ? { icon: ListChecks } : {}) },
    ],
    onValueChange: () => undefined,
  });

describe('shared view switcher', () => {
  it('uses the same compact and overlay geometry for icon and text views', () => {
    for (const iconOnly of [true, false]) {
      const compact = createElement(ControlDensityProvider, {
        density: 'compact',
        children: switcher(iconOnly),
      });
      expect(render(compact)).toContain('--view-switcher-size:40px');
      expect(render(createElement(OverlayControlContext.Provider, { value: true }, compact))).toContain(
        '--view-switcher-size:44px',
      );
      expect(render(switcher(iconOnly))).not.toContain('--view-switcher-size:');
    }
  });

  it('keeps labelled toggle buttons and their selected and disabled states', () => {
    for (const iconOnly of [true, false]) {
      const markup = render(switcher(iconOnly, true));
      expect(markup).toContain('role="group" aria-label="View"');
      const buttons = markup.match(/<button[^>]*>/g) ?? [];
      expect(buttons).toHaveLength(2);
      expect(buttons[0]).toContain('aria-label="Room grid"');
      expect(buttons[0]).toContain('aria-pressed="true"');
      expect(buttons[1]).toContain('aria-label="List of rooms"');
      expect(buttons[1]).toContain('aria-pressed="false"');
      expect(buttons.every((button) => button.includes('disabled'))).toBe(true);
    }
  });

  it('gives direct and workspace consumers the same switcher presentation', () => {
    const direct = render(
      createElement(ControlDensityProvider, {
        density: 'compact',
        children: switcher(true),
      }),
    );
    const workspace = render(
      createElement(DataWorkspace, {
        label: 'View',
        value: 'grid',
        onValueChange: () => undefined,
        views: [
          { value: 'grid', kind: 'grid', label: 'Room grid', render: () => null },
          { value: 'list', kind: 'list', label: 'List of rooms', render: () => null },
        ],
      }),
    );
    const group = (markup: string) => markup.match(/<div[^>]+role="group" aria-label="View">/)?.[0];
    expect(group(direct)).toBeDefined();
    expect(group(workspace)).toEqual(group(direct));
  });
});
