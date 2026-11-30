import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '../provider';
import { ChoicePicker, radioChoiceLimit } from './choice-picker';

const make = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ value: `v${index + 1}`, label: `Lựa chọn ${index + 1}` }));
const render = (count: number, value: string, disabled = false, placeholder?: string) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(ChoicePicker, {
        label: 'Thời lượng',
        value,
        options: make(count),
        disabled,
        placeholder,
        onValueChange: vi.fn(),
      }),
    ),
  );
const radios = (markup: string) => markup.match(/<button[^>]*role="radio"[^>]*>/g) ?? [];

describe('choice picker', () => {
  it('shows up to four options as round radios in one named radio group', () => {
    expect(radioChoiceLimit).toBe(4);
    for (const count of [1, 2, 3, 4]) {
      const markup = render(count, 'v1');
      expect(markup).toContain('role="radiogroup"');
      expect(markup).toContain('aria-label="Thời lượng"');
      expect(radios(markup)).toHaveLength(count);
      expect(markup).not.toContain('<select');
    }
  });

  it('says which radio is chosen and chooses none while the value is empty', () => {
    expect(radios(render(3, 'v2')).map((radio) => /aria-checked="true"/.test(radio))).toEqual([false, true, false]);
    expect(radios(render(3, '')).some((radio) => /aria-checked="true"/.test(radio))).toBe(false);
  });

  it('is one tab stop: the chosen radio, or the first until one is chosen', () => {
    expect(radios(render(3, 'v2')).map((radio) => /tabindex="0"/i.test(radio))).toEqual([false, true, false]);
    expect(radios(render(3, '')).map((radio) => /tabindex="0"/i.test(radio))).toEqual([true, false, false]);
  });

  it('never submits an enclosing form and disables every radio together', () => {
    expect(radios(render(2, '')).every((radio) => radio.includes('type="button"'))).toBe(true);
    expect(radios(render(2, '', true)).every((radio) => /disabled/.test(radio))).toBe(true);
  });

  it('switches to the shared dropdown from five options, by the real list length', () => {
    const markup = render(5, 'v3');
    expect(markup).not.toContain('role="radiogroup"');
    expect(markup).toContain('<select');
    expect(markup).toContain('aria-label="Thời lượng"');
    expect(markup.match(/<option/g)).toHaveLength(5);
    expect(markup).toMatch(/<option[^>]*value="v3"[^>]*selected|<option[^>]*selected[^>]*value="v3"/);
  });

  it('keeps a dropdown unchosen with a placeholder instead of inventing a default', () => {
    const markup = render(6, '', false, 'Chọn thời lượng');
    expect(markup.match(/<option/g)).toHaveLength(7);
    expect(markup).toMatch(/<option[^>]*value=""[^>]*>Chọn thời lượng<\/option>/);
    expect(render(6, '').match(/<option[^>]*value=""[^>]*>Thời lượng<\/option>/)).not.toBeNull();
    expect(render(6, 'v1').match(/<option/g)).toHaveLength(6);
  });
});
