import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { GroupPaymentSelect } from './group-payment-select.web';

const options = [
  { value: 'one', title: 'Trả chung', description: 'Một người trả.' },
  { value: 'each', title: 'Trả riêng', description: 'Mỗi phòng tự trả.' },
];
const render = (props: Partial<Parameters<typeof GroupPaymentSelect<string>>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(GroupPaymentSelect<string>, {
        name: 'paymentMode',
        label: 'Cách thanh toán',
        placeholder: 'Chọn cách thanh toán',
        options,
        value: null,
        onValueChange: () => undefined,
        ...props,
      }),
    ),
  );

describe('group payment select', () => {
  it('opens as one dropdown with nothing chosen', () => {
    const markup = render();
    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('Chọn cách thanh toán');
    expect(markup).not.toContain('Một người trả.');
  });

  it('says what the chosen way means under the dropdown', () => {
    const markup = render({ value: 'each' });
    expect(markup).toContain('Mỗi phòng tự trả.');
    expect(markup).not.toContain('Chọn cách thanh toán');
  });

  it('shows only the chosen way as plain text with the hint once locked', () => {
    const markup = render({ value: 'each', lockedHint: 'Hủy nhận phòng để đổi.' });
    expect(markup).not.toContain('role="combobox"');
    expect(markup).toContain('Trả riêng');
    expect(markup).toContain('Mỗi phòng tự trả.');
    expect(markup).not.toContain('Trả chung');
    expect(markup).toContain('Hủy nhận phòng để đổi.');
  });
});
