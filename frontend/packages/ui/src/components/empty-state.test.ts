import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DataTable, EmptyState, LoadFailedState, MultilineInput, UIProvider } from '../index';

// The provider's theme style sheet is dropped so only the component's own markup is checked.
const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element)).replace(/<style[\s\S]*?<\/style>/g, '');
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('screen states on the web (R7-console-02, R7-14)', () => {
  it('shows a failed load as a quiet status line with one retry button, never as an error block', () => {
    const markup = render(createElement(LoadFailedState, { message: 'Chưa tải được sổ quỹ.', onRetry: () => {} }));
    expect(markup).toMatch(/role="status"/);
    expect(text(markup)).toContain('Chưa tải được sổ quỹ.');
    expect(text(markup)).toContain('Thử lại');
    expect(markup.match(/<button/g)).toHaveLength(1);
    expect(markup).not.toMatch(/role="alert"|danger/i);
  });

  it('keeps the empty state as a status line', () => {
    const markup = render(createElement(EmptyState, { message: 'Chưa có thông báo.' }));
    expect(markup).toMatch(/role="status"/);
    expect(text(markup)).toContain('Chưa có thông báo.');
  });

  it('sets an empty state icon apart from the message as decoration', () => {
    const markup = render(
      createElement(EmptyState, { message: 'Chưa có thông báo.', icon: createElement('i', { id: 'glyph' }) }),
    );
    expect(markup).toMatch(/role="status"/);
    expect(markup).toMatch(/aria-hidden="true"[^>]*>(<[^>]+>)*<i id="glyph">/);
    expect(text(markup)).toContain('Chưa có thông báo.');
  });

  it('says "nothing yet" for an empty table only while no filter narrows it', () => {
    const table = (filtered: boolean, emptyMessage?: string) =>
      text(
        render(
          createElement(DataTable<{ id: string }>, {
            label: 'Đăng ký dùng thử',
            columns: [{ key: 'id', title: 'Mã', render: (row) => row.id }],
            rows: [],
            rowKey: (row) => row.id,
            emptyMessage,
            filtered,
          }),
        ),
      );
    expect(table(false, 'Chưa có đăng ký dùng thử.')).toContain('Chưa có đăng ký dùng thử.');
    expect(table(true, 'Chưa có đăng ký dùng thử.')).toContain('Không có kết quả phù hợp');
    expect(table(true, 'Chưa có đăng ký dùng thử.')).not.toContain('Chưa có đăng ký dùng thử.');
    expect(table(false)).toContain('Không có kết quả phù hợp');
  });

  it('replaces the whole empty table by the first-use state, but never while a filter narrows it', () => {
    const table = (filtered: boolean) =>
      text(
        render(
          createElement(DataTable<{ id: string }>, {
            label: 'Sổ quỹ',
            columns: [{ key: 'id', title: 'Mã phiếu', render: (row) => row.id }],
            rows: [],
            rowKey: (row) => row.id,
            emptyState: createElement(EmptyState, {
              message: 'Chưa có phiếu.',
              hint: 'Bắt đầu bằng phiếu đầu tiên.',
              illustration: createElement('svg'),
            }),
            filtered,
          }),
        ),
      );
    const first = table(false);
    expect(first).toContain('Chưa có phiếu.');
    expect(first).toContain('Bắt đầu bằng phiếu đầu tiên.');
    expect(first).not.toContain('Mã phiếu');
    const narrowed = table(true);
    expect(narrowed).toContain('Không có kết quả phù hợp');
    expect(narrowed).toContain('Mã phiếu');
    expect(narrowed).not.toContain('Chưa có phiếu.');
  });

  it('gives a multiline field the muted placeholder colour of a single-line input (R7-18)', () => {
    const markup = render(createElement(MultilineInput, { placeholder: 'Số nhà, đường' }));
    expect(markup).toMatch(/placeholder="Số nhà, đường"/);
    // Tamagui paints `::placeholder` from this variable; without it the placeholder took the text colour.
    expect(markup).toMatch(/<textarea[^>]*style="[^"]*--t_placeholderColor:var\(--placeholderColor\)/);
  });
});
