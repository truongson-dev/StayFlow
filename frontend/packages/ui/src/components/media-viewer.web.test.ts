import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '../provider';
import { MediaViewer } from './media-viewer.web';

const render = (kind: 'image' | 'video', onError?: () => void, errorMessage?: string) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(MediaViewer, {
        name: kind === 'image' ? 'photo.png' : 'movie.mp4',
        url: 'blob:original-media',
        kind,
        closeLabel: 'Close preview',
        downloadLabel: 'Download file',
        zoomInLabel: 'Zoom in',
        zoomOutLabel: 'Zoom out',
        onClose: () => undefined,
        onError,
        errorMessage,
      }),
    ),
  );

describe('media viewer fallback semantics', () => {
  it('keeps the default named image and original download URL without requiring an error callback', () => {
    const markup = render('image');
    expect(markup).toMatch(/<dialog[^>]*aria-label="photo.png"/);
    expect(markup).toMatch(/<img[^>]*src="blob:original-media"[^>]*alt="photo.png"/);
    expect(markup).toContain('href="blob:original-media" download="photo.png"');
    expect(markup).toContain('Close preview');
    expect(markup).not.toContain('role="alert"');
  });

  it('keeps video playback and the downloadable source available when failure handling is supplied', () => {
    const onError = vi.fn();
    const markup = render('video', onError);
    expect(markup).toMatch(/<video[^>]*src="blob:original-media"[^>]*controls=""/);
    expect(markup).toContain('href="blob:original-media" download="movie.mp4"');
    expect(markup).not.toMatch(/<video[^>]*autoplay/i);
    expect(onError).not.toHaveBeenCalled();
  });

  it.each(['image', 'video'] as const)(
    'keeps caller failure feedback inside the %s dialog with source and download intact',
    (kind) => {
      const reason = 'Không thể mở tệp này. Bạn có thể tải tệp để xem.';
      const markup = render(kind, () => undefined, reason);
      const dialog = markup.slice(markup.indexOf('<dialog'), markup.indexOf('</dialog>'));
      expect(dialog).toMatch(/role="alert"[^>]*>Không thể mở tệp này\. Bạn có thể tải tệp để xem\.</);
      expect(dialog).toContain('src="blob:original-media"');
      expect(dialog).toContain('href="blob:original-media"');
      expect(dialog).toContain('Download file');
      expect(dialog.indexOf('role="alert"')).toBeLessThan(dialog.indexOf(`src="blob:original-media"`));
    },
  );
});
