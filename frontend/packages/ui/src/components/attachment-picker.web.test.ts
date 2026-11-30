import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { AttachmentPicker, type AttachmentPickerProps } from './attachment-picker.web';

const attachments = [
  { name: 'photo-one.png', url: 'blob:photo-one', mediaType: 'image/png', sizeBytes: 1024 },
  { name: 'video-two.mp4', url: 'blob:video-two', mediaType: 'video/mp4' },
  { name: 'photo-three.png', url: 'blob:photo-three', mediaType: 'image/png' },
];
const render = (props: Partial<AttachmentPickerProps> = {}) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(AttachmentPicker, {
        attachments,
        disabled: false,
        accept: 'image/*,video/*',
        hint: 'Tối đa 25 MB/tệp',
        onFiles: () => undefined,
        onRemove: () => undefined,
        ...props,
      }),
    ),
  );

describe('attachment picker presentation', () => {
  it('keeps the existing heading and every attachment when compact is omitted', () => {
    const markup = render();
    expect(markup).toContain('Ảnh / video');
    expect(markup).toContain('Không bắt buộc');
    for (const file of attachments) expect(markup).toContain(`aria-label="Bỏ tệp ${file.name}"`);
    expect(markup).not.toContain('aria-label="Xem tất cả');
  });

  it('offers two named previews and an all-files action without duplicating a heading', () => {
    const markup = render({ compact: true, onPreview: () => undefined, onOpenAll: () => undefined });
    expect(markup).not.toContain('Ảnh / video');
    expect(markup).toContain('aria-label="Xem tệp photo-one.png"');
    expect(markup).toContain('aria-label="Xem tệp video-two.mp4"');
    expect(markup).toContain('aria-label="Xem tất cả 3 tệp"');
    expect(markup).not.toContain('photo-three.png');
    expect(markup).toContain('1 KB');
    expect(markup).toMatch(/<span[^>]*title="photo-one.png"/);
    // Thumbnails are named actions, not an autoplaying nested media control.
    expect(markup).toMatch(/<button[^>]*type="button"[^>]*aria-label="Xem tệp photo-one.png"/);
    expect(markup).toContain('<video');
    expect(markup).not.toMatch(/<video[^>]*(autoplay|controls)/i);
  });

  it('retains every file when no gallery callback is provided', () => {
    const markup = render({ compact: true, onPreview: () => undefined });
    for (const file of attachments) expect(markup).toContain(`aria-label="Xem tệp ${file.name}"`);
    expect(markup).not.toContain('aria-label="Xem tất cả');
  });

  it('links caller validation to the file input and visible add action', () => {
    const markup = render({ compact: true, error: 'Tệp quá lớn. Chọn tệp dưới 25 MB.' });
    const input = markup.match(/<input[^>]*>/)?.[0] ?? '';
    const id = /\bid="([^"]+)"/.exec(input)?.[1];
    expect(id).toBeTruthy();
    expect(input).toContain('aria-invalid="true"');
    expect(input).toContain(`aria-describedby="${id}-hint ${id}-error"`);
    const add = markup.match(/<button[^>]*aria-label="Thêm ảnh hoặc video"[^>]*>/)?.[0] ?? '';
    expect(add).toContain(`aria-describedby="${id}-hint ${id}-error"`);
    expect(markup).toMatch(new RegExp(`id="${id}-error"[^>]*role="alert"`));
    expect(markup).toContain('Tệp quá lớn. Chọn tệp dưới 25 MB.');
  });

  it('reuses the named native chooser without rendering an unbounded attachment list', () => {
    const markup = render({ triggerOnly: true, error: 'Tệp quá lớn.' });
    expect(markup).toContain('aria-label="Thêm ảnh hoặc video"');
    expect(markup).toContain('aria-label="Ảnh hoặc video"');
    expect(markup).toContain('type="file"');
    expect(markup).toContain('multiple=""');
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).not.toContain('photo-one.png');
    expect(markup).not.toContain('<img');
  });

  it('keeps an empty compact picker visibly actionable', () => {
    const markup = render({ compact: true, attachments: [] });
    expect(markup).toContain('aria-label="Thêm ảnh hoặc video"');
    expect(markup).toContain('Tối đa 25 MB/tệp');
    expect(markup).not.toContain('aria-label="Xem tệp');
  });
});
