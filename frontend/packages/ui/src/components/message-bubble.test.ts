import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { MessageBubble } from './message-bubble';
import { MessageBubble as DesktopMessageBubble } from './message-bubble.web';
import { Text } from './typography';

const sender = 'Nguyễn Người gửi với tên đầy đủ rất dài';
const time = '15:00 15/10/2026';
const body = 'Nội dung nguyên vẹn để mở và đọc trong cuộc trò chuyện.';

describe('message bubble presentation', () => {
  it.each([false, true])('guest presentation retains sender, date and content without an avatar for own=%s', (own) => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(MessageBubble, {
          own,
          compact: true,
          presentation: 'guest',
          sender,
          time,
          children: createElement(Text, null, body),
        }),
      ),
    );
    expect(markup).toContain(sender);
    expect(markup).toContain(body);
    expect(markup.split(time)).toHaveLength(2);
    expect(markup).not.toContain('aria-hidden="true"');
  });
  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ] as const)('retains sender, time and content for own=%s compact=%s', (own, compact) => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(MessageBubble, {
          own,
          compact,
          sender,
          time,
          children: createElement(Text, null, body),
        }),
      ),
    );
    expect(markup).toContain(sender);
    expect(markup).toContain(time);
    expect(markup).toContain(body);
    // Presentation cannot invent delivery state, recipient identity or a selected control.
    expect(markup).not.toContain('aria-pressed');
    expect(markup).not.toContain('aria-selected');
    expect(markup).not.toMatch(/<button\b/);
    if (!own) expect(markup).toContain('aria-hidden="true"');
  });
});

describe('desktop message bubble merge behavior', () => {
  it.each(['desktop', 'compact'] as const)(
    'keeps attachment-only messages and their controls for %s',
    (presentation) => {
      const markup = renderToStaticMarkup(
        createElement(DesktopMessageBubble, {
          own: true,
          author: sender,
          timestamp: time,
          presentation,
          children: null,
          attachments: createElement('a', { href: '/attachment' }, 'Attachment'),
          actions: createElement('button', null, 'Message actions'),
        }),
      );
      expect(markup).toContain(sender);
      expect(markup).toContain(time);
      expect(markup.match(/href="\/attachment"/g)).toHaveLength(1);
      expect(markup).toContain('Message actions');
      expect(markup).not.toMatch(/class="[^"]*bubble"/);
    },
  );

  it('keeps assistant copy controls without reserving an empty sender header', () => {
    const markup = renderToStaticMarkup(
      createElement(DesktopMessageBubble, {
        own: true,
        presentation: 'compact',
        actionPlacement: 'below',
        tone: 'neutral',
        label: 'Your question',
        children: body,
        actions: createElement('button', null, 'Copy'),
      }),
    );
    expect(markup).toContain(body);
    expect(markup).toContain('Copy');
    expect(markup).toContain('aria-label="Your question"');
    expect(markup).not.toContain('<header');
  });
});
