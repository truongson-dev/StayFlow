import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { OverlayControlContext } from '../presentation-context';
import { Button } from './button';
import { ControlDensityProvider, useControlGeometry } from './control-density';
import { RecordCard } from './record-detail.web';

function Probe() {
  const { density, height } = useControlGeometry();
  return createElement('output', null, `${density}:${height ?? 'default'}`);
}
const render = (children: ReactNode) => renderToStaticMarkup(createElement(UIProvider, null, children));
const compact = (children: ReactNode) => createElement(ControlDensityProvider, { density: 'compact', children });

describe('shared control density', () => {
  it('leaves existing consumers unchanged and resets compact controls inside overlays', () => {
    expect(render(createElement(Probe))).toContain('default:default');
    expect(render(compact(createElement(Probe)))).toContain('compact:40');
    expect(
      render(compact(createElement(OverlayControlContext.Provider, { value: true }, createElement(Probe)))),
    ).toContain('comfortable:44');
  });

  it('retains explicit measured geometry while action and icon variants follow their surrounding density', () => {
    const html = render(compact(createElement(Button, { height: 28, minHeight: 28, children: 'Calendar day' })));
    const button = /<button[^>]*>/.exec(html)?.[0];
    expect(button).toContain('_height-28px');
    expect(button).not.toContain('_height-40px');
    const icon = /<button[^>]*>/.exec(
      render(compact(createElement(Button, { compactIcon: true, 'aria-label': 'More' }))),
    )?.[0];
    expect(icon).toContain('_height-40px');
    expect(icon).toContain('_width-40px');
  });

  it('uses consistent geometry for primary, outline, ghost and compact actions in each density', () => {
    for (const density of ['compact', 'comfortable'] as const) {
      const height = density === 'compact' ? 40 : 44;
      for (const intent of ['primary', 'outline', 'ghost', 'danger', 'link'] as const) {
        const html = render(
          createElement(ControlDensityProvider, {
            density,
            children: createElement(Button, { intent, compactAction: true, children: 'Action' }),
          }),
        );
        const button = /<button[^>]*>/.exec(html)?.[0];
        expect(button).toContain(`_height-${height}px`);
        expect(html).toContain('_fs-14px');
      }
    }
    const defaultAction = /<button[^>]*>/.exec(
      render(createElement(Button, { compactAction: true, children: 'Native default' })),
    )?.[0];
    expect(defaultAction).toContain('_height-44px');
    expect(defaultAction).toBeDefined();
  });

  it('forwards caller CSS classes to the actual button without adding a wrapper', () => {
    const html = render(
      compact(
        createElement(Button, {
          className: 'custom-trigger collapsed',
          disabled: true,
          'aria-label': 'Choose language',
          children: 'Locale',
        }),
      ),
    );
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('custom-trigger');
    expect(buttons[0]).toContain('collapsed');
    expect(buttons[0]).toContain('disabled');
    expect(buttons[0]).toContain('aria-label="Choose language"');
    expect(html).toContain('_fs-14px');
    expect(buttons[0]).toContain('_height-40px');
    expect(buttons[0]).not.toContain('_height-t-size-true');
  });

  it('keeps record footer actions separate from the labelled reading content', () => {
    const html = render(
      createElement(RecordCard, {
        title: 'Room 101',
        fields: [{ label: 'Rate', value: 'Daily' }],
        actions: createElement(Button, null, 'Manage stay'),
      }),
    );
    expect(html).toMatch(/<article[^>]+aria-label="Room 101"/);
    expect(html).toContain('<dt>Rate</dt><dd>Daily</dd>');
    expect(html).toMatch(/<footer[^>]*><button/);
    expect(html).not.toMatch(/<button[^>]*>[\s\S]*<article/);
  });
});
