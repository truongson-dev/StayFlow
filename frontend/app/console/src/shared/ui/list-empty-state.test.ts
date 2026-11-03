import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { UIProvider } from '@di/ui';
import { ListEmptyState } from './list-empty-state';

// The provider's theme style sheet is dropped so only the component's own markup is checked.
const render = (props: Parameters<typeof ListEmptyState>[0]) =>
  renderToStaticMarkup(createElement(UIProvider, null, createElement(ListEmptyState, props))).replace(
    /<style[\s\S]*?<\/style>/g,
    '',
  );
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const base = { title: 'Chưa có mặt hàng', message: 'Theo dõi hàng hóa, dịch vụ và tồn kho.' };

it('says what the tab is for, the first step and offers its button', () => {
  const markup = render({
    ...base,
    step: { hint: 'Thêm mặt hàng trước khi tạo phiếu kho.', label: 'Thêm mặt hàng', onPress: () => undefined },
  });
  expect(markup).toMatch(/role="status"/);
  expect(markup).toMatch(/<svg[^>]*aria-hidden="true"/);
  expect(text(markup)).toContain('Chưa có mặt hàng');
  expect(text(markup)).toContain('Theo dõi hàng hóa, dịch vụ và tồn kho.');
  expect(text(markup)).toContain('Thêm mặt hàng trước khi tạo phiếu kho.');
  expect(markup.match(/<button/g)).toHaveLength(1);
});

it('does not tell a viewer who has no step to take one, and shows no button', () => {
  const markup = render({ ...base, note: 'Biến động xuất hiện sau khi nhập kho bằng phiếu.' });
  expect(text(markup)).toContain('Theo dõi hàng hóa, dịch vụ và tồn kho.');
  expect(text(markup)).toContain('Biến động xuất hiện sau khi nhập kho bằng phiếu.');
  expect(markup).not.toMatch(/<button/);
  expect(text(render(base))).not.toContain('Thêm mặt hàng');
});
