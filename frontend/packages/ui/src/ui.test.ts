import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getTokenValue } from 'tamagui';
import { describe, expect, it } from 'vitest';
import * as icons from './icons';

import {
  Badge,
  Button,
  Check,
  Checkbox,
  Input,
  InputOTP,
  PasswordInput,
  SelectField,
  Text,
  UIProvider,
  YStack,
  createUIConfig,
  designTokens,
  uiConfig,
} from './index';
import { createDesktopUIConfig } from './desktop-config';
import { createMobileUIConfig } from './mobile-config';

/**
 * The opacity an element is painted with: its own and every ancestor's opacity multiplied, from inline styles and
 * the atomic rules in the rendered style sheet (a rule scoped to an attribute applies when the element has it).
 */
function paintedOpacity(markup: string, element: RegExp) {
  const css = [...markup.matchAll(/<style[^>]*>([^<]*)<\/style>/g)].map(([, sheet]) => sheet).join('');
  const rules = css.split('}').flatMap((rule) => {
    const [selector = '', body = ''] = rule.split('{');
    const value = body.match(/(?:^|;)opacity:([\d.]+)/)?.[1];
    const target = selector.trim().match(/\.([\w-]+)(?:\[([\w-]+)\])?$/);
    return value && target ? [{ name: target[1]!, attribute: target[2], value: Number(value) }] : [];
  });
  const own = (tag: string) => {
    const inline = tag.match(/style="[^"]*\bopacity:([\d.]+)/);
    if (inline) return Number(inline[1]);
    const names = tag.match(/class="([^"]*)"/)?.[1]?.split(/\s+/) ?? [];
    const matching = rules.filter(
      (rule) => names.includes(rule.name) && (!rule.attribute || new RegExp(`\\s${rule.attribute}=`).test(tag)),
    );
    // An attribute-scoped rule is the more specific one.
    return (matching.find((rule) => rule.attribute) ?? matching[0])?.value ?? 1;
  };
  const open: string[] = [];
  for (const [tag, closing, name] of markup.matchAll(/<(\/?)([a-z]+)\b[^>]*>/g)) {
    if (element.test(tag)) return [...open, tag].reduce((opacity, ancestor) => opacity * own(ancestor), 1);
    if (closing) open.pop();
    else if (!/^(input|img|br|hr|meta|link|source)$/.test(name!) && !tag.endsWith('/>')) open.push(tag);
  }
  throw new Error('element not rendered');
}

describe('shared UI configuration', () => {
  it('scopes Lucide stroke weight to an application with a minimum of one', () => {
    const render = (weight?: number, explicit?: number) =>
      renderToStaticMarkup(
        createElement(UIProvider, { iconStrokeWidth: weight }, createElement(Check, { strokeWidth: explicit })),
      );
    expect(render()).toContain('stroke-width="1.5"');
    expect(render(0.75)).toContain('stroke-width="1"');
    expect(render(2, 0.75)).toContain('stroke-width="1"');
    expect(render(2)).toContain('stroke-width="2"');
    expect(render(2, 1.5)).toContain('stroke-width="1.5"');
  });

  it('renders every public icon with unfilled, rounded strokes in both themes', () => {
    const entries = Object.entries(icons);
    for (const theme of ['light', 'dark'] as const) {
      // One app provider per theme retains all icon assertions without rebuilding the theme for every glyph.
      const markup = renderToStaticMarkup(
        createElement(
          UIProvider,
          { theme },
          entries.map(([name, Icon]) => createElement(Icon, { key: name })),
        ),
      );
      const rendered = markup.match(/<svg\b[^>]*>/g) ?? [];
      expect(rendered).toHaveLength(entries.length);
      for (const [index, [name]] of entries.entries()) {
        const svg = rendered[index];
        expect(svg, name).toContain('fill="none"');
        expect(svg, name).toContain('stroke-width="1.5"');
        expect(svg, name).toContain('stroke-linecap="round"');
        expect(svg, name).toContain('stroke-linejoin="round"');
      }
    }
  });

  it('preserves operation light colors and resolves dark semantic roles from the shared theme', () => {
    expect(uiConfig.themes.light.operationsTextMutedThemed.val).toBe('#6D85BF');
    expect(uiConfig.themes.dark.operationsTextMutedThemed.val).toBe(uiConfig.themes.dark.gray11.val);
    expect(uiConfig.themes.light.mobileTextPrimary.val).toBe('#000e44');
    const overridden = createUIConfig({ color: { mobileTextPrimary: '#123456' } });
    expect(overridden.themes.light.mobileTextPrimary.val).toBe('#123456');
  });

  it('renders representative components under both supported root themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const markup = renderToStaticMarkup(
        createElement(
          UIProvider,
          { theme },
          createElement(
            YStack,
            null,
            createElement(Button, null, 'Submit'),
            createElement(Input, { placeholder: 'Name' }),
            createElement(Badge, null, 'Ready'),
          ),
        ),
      );

      expect(markup).toContain('Submit');
      expect(markup).toContain('placeholder="Name"');
      expect(markup).toContain('Ready');
      expect(markup).toContain(`t_${theme}`);
    }
  });

  it('provides component default size, spacing, radius, typography, and theme CSS', () => {
    expect(getTokenValue('$true', 'size')).toBeGreaterThan(0);
    expect(getTokenValue('$true', 'space')).toBeGreaterThan(0);
    expect(getTokenValue('$true', 'radius')).toBeGreaterThan(0);
    expect(uiConfig.fonts.body.letterSpacing['1']).toBe(0);
    expect(uiConfig.getCSS()).toContain('--background');
    expect(uiConfig.themes.light.background.val).not.toEqual(uiConfig.themes.dark.background.val);
  });

  it('uses the company brand while retaining existing dimensions', () => {
    const config = createUIConfig();
    expect(config.themes.light.primary.val).toBe('#186E88');
    expect(config.themes.light.color.val).toBe('#080D66');
    expect(config.tokens.size.field.val).toBe(36);
    expect(config.tokens.radius.button.val).toBe(10);
    expect(config.fonts.body.size.body).toBe(14);
    expect(config.fonts.body.lineHeight.body).toBe(20);
  });

  it('never gives a text style a line box shorter than its glyphs, so a scrolling parent cannot clip the top', () => {
    for (const [name, config] of Object.entries({
      shared: uiConfig,
      desktop: createDesktopUIConfig(),
      mobile: createMobileUIConfig(),
    })) {
      const { size, lineHeight } = config.fonts.body;
      for (const [key, fontSize] of Object.entries(size))
        expect(lineHeight[key as keyof typeof lineHeight], `${name} ${key}`).toBeGreaterThanOrEqual(fontSize);
    }
  });

  it('has a display style for large numerals that sits above the 20px body line height Text defaults to', () => {
    const { display } = designTokens.typography;
    expect(display.size).toBeGreaterThan(designTokens.typography.body.lineHeight);
    expect(display.lineHeight).toBeGreaterThan(display.size);
    expect(uiConfig.fonts.body.lineHeight.display).toBe(display.lineHeight);
  });

  it('merges only supplied token values without mutating the Penpot defaults', () => {
    const config = createUIConfig({
      size: { field: 48, otpWidth: 44 },
      radius: { field: 12 },
      color: { primary: '#123456' },
      typography: { body: { size: 18, lineHeight: 26 } },
    });
    expect(config.tokens.size.field.val).toBe(48);
    expect(config.tokens.size.button.val).toBe(44);
    expect(config.tokens.radius.field.val).toBe(12);
    expect(config.themes.light.primary.val).toBe('#123456');
    expect(config.fonts.body.size.body).toBe(18);
    expect(config.fonts.body.weight.body).toBe('400');
    expect(designTokens.size.field).toBe(36);
    expect(uiConfig.tokens.size.field.val).toBe(36);
    const markup = renderToStaticMarkup(
      createElement(UIProvider, { config }, createElement(Text, { variant: 'body' }, 'Custom type')),
    );
    expect(markup).toContain('Custom type');
    expect(config.getCSS()).toContain('26px');
    createUIConfig();
  });

  it('sizes the default select like a text input', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(SelectField, { value: 'a', options: [{ value: 'a', label: 'A' }], onValueChange: () => {} }),
      ),
    );
    expect(markup).toContain(`font-size:${designTokens.typography.body.size}px`);
    expect(markup).toContain('font-family:&quot;Roboto Condensed&quot;');
  });

  it('puts adjacent options of one group under its heading and leaves ungrouped options alone', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(SelectField, {
          value: 'b',
          options: [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B', group: 'Deluxe' },
            { value: 'c', label: 'C', group: 'Deluxe' },
            { value: 'd', label: 'D', group: 'Suite' },
          ],
          onValueChange: () => {},
        }),
      ),
    );
    expect(markup.match(/<optgroup/g)).toHaveLength(2);
    expect(markup).toMatch(/<option value="a"[^>]*>A<\/option><optgroup label="Deluxe"><option value="b"/);
    expect(markup).toMatch(/C<\/option><\/optgroup><optgroup label="Suite">/);
  });

  it('exposes one autofill input for OTP and hides decorative cells from accessibility', () => {
    const markup = renderToStaticMarkup(
      createElement(UIProvider, null, createElement(InputOTP, { defaultValue: '12a34567', length: 6 })),
    );
    expect(markup.match(/<input\b/g)).toHaveLength(1);
    expect(markup).toContain('value="123456"');
    expect(markup).toContain('autoComplete="one-time-code"');
    expect(markup).toContain('aria-hidden="true"');
  });

  it('keeps the OTP editing input invisible and the cells centered in every state', () => {
    const render = (props: Partial<Parameters<typeof InputOTP>[0]>) =>
      renderToStaticMarkup(
        createElement(UIProvider, null, createElement(InputOTP, { value: '004219', length: 6, ...props })),
      );
    // Disabled Input styles reset the field's own opacity (0.5, or 1 on desktop surfaces); whatever the field
    // state, the opacity the browser paints the typed code with stays 0.
    for (const props of [{}, { disabled: true }, { disabled: true, appearance: 'desktop' as const }]) {
      expect(paintedOpacity(render(props), /^<input\b/)).toBe(0);
    }
    // Both the component and its cell frame center; the frame takes the cells' width, not the input's.
    expect(render({})).toMatch(
      /<div class="[^"]*_alignSelf-center[^"]*"><div style="display:grid;max-width:100%;min-width:0;align-self:center"/,
    );
  });

  it('masks passwords by default on web and labels the visibility control', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(PasswordInput, {
          defaultValue: 'sample',
          showPasswordLabel: 'Show password',
          hidePasswordLabel: 'Hide password',
        }),
      ),
    );
    expect(markup).toContain('type="password"');
    expect(markup).toContain('aria-label="Show password"');
  });

  it('renders checkbox states with Lucide indicators and accessible semantics', () => {
    for (const checked of [true, 'indeterminate'] as const) {
      const markup = renderToStaticMarkup(
        createElement(UIProvider, null, createElement(Checkbox, { checked, 'aria-label': 'Selection' })),
      );
      expect(markup).toContain(`aria-checked="${checked === true ? 'true' : 'mixed'}"`);
      expect(markup).toContain('<svg');
    }
  });

  it('uses the shared icon size by default and accepts an explicit size', () => {
    for (const [size, expected] of [
      [undefined, 16],
      [24, 24],
    ] as const) {
      const markup = renderToStaticMarkup(createElement(UIProvider, null, createElement(Check, { size })));
      expect(markup).toContain(`width="${expected}"`);
      expect(markup).toContain('stroke="#080D66"');
    }
  });
});
