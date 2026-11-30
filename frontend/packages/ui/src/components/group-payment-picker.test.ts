import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { GroupPaymentPicker } from './group-payment-picker';

const options = [
  { value: 'one', title: 'Trả chung', description: 'Một người trả.' },
  { value: 'each', title: 'Trả riêng', description: 'Mỗi phòng tự trả.' },
];
const render = (props: Partial<Parameters<typeof GroupPaymentPicker<string>>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(GroupPaymentPicker<string>, {
        label: 'Cách thanh toán',
        options,
        value: null,
        onValueChange: () => undefined,
        ...props,
      }),
    ),
  );
const radios = (markup: string) => [...markup.matchAll(/<button[^>]*role="radio"[^>]*>/g)].map(([tag]) => tag);

describe('group payment picker', () => {
  it('offers every way as a radio with nothing chosen, never a submit button', () => {
    const markup = render();
    expect(markup).toContain('role="radiogroup"');
    expect(markup).toContain('aria-label="Cách thanh toán"');
    expect(radios(markup)).toHaveLength(2);
    expect(markup).not.toContain('aria-checked="true"');
    for (const radio of radios(markup)) expect(radio).toContain('type="button"');
  });

  it('marks only the given value', () => {
    const [first, second] = radios(render({ value: 'each' }));
    expect(first).toContain('aria-checked="false"');
    expect(second).toContain('aria-checked="true"');
  });
});
