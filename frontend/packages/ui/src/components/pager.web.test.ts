import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../index';
import { Pagination } from './pager.web';

const render = (props: Parameters<typeof Pagination>[0]) =>
  renderToStaticMarkup(createElement(UIProvider, null, createElement(Pagination, props)));

describe('Pagination', () => {
  it('renders nothing for an empty list, even with a page size choice (R6 Low)', () => {
    const empty = render({ page: 0, size: 10, total: 0, onPage: () => {}, sizes: [10, 20], onSize: () => {} });
    expect(empty).not.toContain('<nav');
    expect(empty).not.toContain('trong 0');
  });

  it('shows the row range and numbered pages when the total is known', () => {
    const markup = render({ page: 1, size: 10, total: 25, onPage: () => {} });
    expect(markup).toContain('11–20 trong 25');
    expect(markup).toContain('aria-current="page"');
  });

  it('says when the list was loaded with the time the caller formatted', () => {
    expect(render({ page: 0, size: 10, total: 25, onPage: () => {}, updatedAt: '06:05' })).toContain(
      'Cập nhật lúc 06:05',
    );
    expect(render({ page: 0, size: 10, total: 25, onPage: () => {} })).not.toContain('Cập nhật');
  });
});
