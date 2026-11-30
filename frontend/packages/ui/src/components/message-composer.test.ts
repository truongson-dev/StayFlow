import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { MessageComposer } from './message-composer.web';

const render = (loading: boolean) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(MessageComposer, {
        presentation: 'guest',
        value: 'Ảnh phòng',
        placeholder: 'Tin nhắn',
        disabled: false,
        loading,
        empty: false,
        accept: 'image/*,video/*',
        hint: '10 tệp',
        attachments: [
          { name: 'room.png', mediaType: 'image/png', url: 'blob:room' },
          { name: 'room.mp4', mediaType: 'video/mp4', url: 'blob:video' },
        ],
        onChange: () => undefined,
        onFiles: () => undefined,
        onRemove: () => undefined,
        onSend: () => undefined,
        onPreview: () => undefined,
        labels: {
          input: 'Tin nhắn',
          attach: 'Thêm ảnh',
          send: 'Gửi',
          sending: 'Đang gửi',
          remove: (name) => `Bỏ ${name}`,
        },
      }),
    ),
  );

describe('guest media draft rail', () => {
  it('offers named image and video previews and individual remove controls without a dialog', () => {
    const markup = render(false);
    for (const name of ['room.png', 'room.mp4', 'Bỏ room.png', 'Bỏ room.mp4', 'Gửi'])
      expect(markup).toContain(`aria-label="${name}"`);
    expect(markup).not.toContain('role="dialog"');
    expect(markup).toContain('Ảnh phòng');
  });
  it('keeps previews and caption while sending and disables interaction', () => {
    const markup = render(true);
    expect(markup).toContain('aria-label="Đang gửi"');
    expect(markup).toContain('Ảnh phòng');
    expect(markup).toContain('blob:room');
    for (const name of ['room.png', 'room.mp4', 'Bỏ room.png', 'Bỏ room.mp4']) {
      const control = markup.match(new RegExp(`<[^>]*aria-label="${name}"[^>]*>`))?.[0];
      expect(control).toMatch(/aria-disabled="true"| disabled=""/);
    }
  });
});
