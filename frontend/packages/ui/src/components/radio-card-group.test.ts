import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '../provider';
import { Bell, Package } from '../icons';
import { RadioCardGroup } from './radio-card-group.web';

const options = [
  { value: '101', title: '101', description: 'Phòng Đơn' },
  { value: '102', title: '102', description: 'Phòng Đơn' },
  { value: '103', title: '103' },
];
const render = (value: string, disabled = false) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(RadioCardGroup, { label: 'Phòng sẵn sàng', value, options, disabled, onValueChange: vi.fn() }),
    ),
  );
const radios = (markup: string) => markup.match(/<button[^>]*>/g) ?? [];

describe('radio cards', () => {
  it('is one named radio group with every card a named radio that says if it is chosen', () => {
    const markup = render('102');
    expect(markup).toContain('role="radiogroup"');
    expect(markup).toContain('aria-label="Phòng sẵn sàng"');
    expect(radios(markup).map((radio) => /aria-checked="true"/.test(radio))).toEqual([false, true, false]);
    expect(radios(markup).every((radio) => radio.includes('role="radio"'))).toBe(true);
    expect(radios(markup)[0]).toContain('aria-description="Phòng Đơn"');
  });

  it('is one tab stop: the chosen card, or the first until one is chosen', () => {
    expect(radios(render('102')).map((radio) => /tabindex="0"/i.test(radio))).toEqual([false, true, false]);
    expect(radios(render('')).map((radio) => /tabindex="0"/i.test(radio))).toEqual([true, false, false]);
    expect(radios(render('102')).filter((radio) => /tabindex="-1"/i.test(radio))).toHaveLength(2);
  });

  it('never submits an enclosing form', () => {
    expect(radios(render('')).every((radio) => radio.includes('type="button"'))).toBe(true);
  });

  it('describes a card by its description and its example, and shows an icon only when one is given', () => {
    const typed = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(RadioCardGroup, {
          label: 'Loại',
          value: 'GOODS',
          minCardWidth: 180,
          options: [
            { value: 'GOODS', title: 'Hàng hóa', description: 'Có tồn kho.', detail: 'VD: nước suối', icon: Package },
            { value: 'SERVICE', title: 'Dịch vụ', description: 'Không tính tồn kho.', icon: Bell },
          ],
          onValueChange: vi.fn(),
        }),
      ),
    );
    expect(radios(typed)[0]).toContain('aria-description="Có tồn kho. VD: nước suối"');
    expect(radios(typed)[1]).toContain('aria-description="Không tính tồn kho."');
    expect(typed).toContain('VD: nước suối');
    expect(typed.match(/<svg/g)).toHaveLength(3);
    expect(render('102').match(/<svg/g)).toHaveLength(1);
  });

  it('shows the picture of a card above its title and keeps the card one named radio', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(RadioCardGroup, {
          label: 'Cách nhập',
          value: 'TEMPLATE',
          minCardWidth: 240,
          options: [
            {
              value: 'TEMPLATE',
              title: 'Tự nhập vào file mẫu',
              description: 'Tải file có sẵn dữ liệu.',
              illustration: createElement('span', { 'data-picture': 'template' }),
            },
            {
              value: 'EXTERNAL',
              title: 'Đã có file từ hệ thống khác',
              illustration: createElement('i', { 'data-picture': 'other' }),
            },
          ],
          onValueChange: vi.fn(),
        }),
      ),
    );
    expect(markup).toContain('data-picture="template"');
    expect(markup.indexOf('data-picture="template"')).toBeLessThan(markup.indexOf('>Tự nhập vào file mẫu<'));
    expect(radios(markup).map((radio) => /aria-checked="true"/.test(radio))).toEqual([true, false]);
  });
});
