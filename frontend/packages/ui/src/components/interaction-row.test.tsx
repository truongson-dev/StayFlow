import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Button, FeedItem, InteractionRow, TaskPreview, UIProvider } from '../index';

const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element));

it('keeps progress inside the primary task action and menu/history outside it', () => {
  const html = render(
    createElement(TaskPreview, {
      title: 'Task',
      status: 'Waiting',
      openLabel: 'Open task',
      onOpen() {},
      steps: [{ label: 'Progress label', reached: true }],
      actions: createElement(Button, { 'aria-label': 'Menu' }, 'Menu'),
      footer: createElement(InteractionRow, { 'aria-label': 'History' }, 'History'),
    }),
  );
  const primary = html.match(/<button[^>]*aria-label="Open task"[^>]*>([\s\S]*?)<\/button>/)?.[1];
  expect(primary).toContain('Progress label');
  expect(primary).not.toContain('aria-label="Menu"');
  expect(primary).not.toContain('aria-label="History"');
});

it('renders read-only task content without a fake button', () => {
  const html = render(createElement(TaskPreview, { title: 'Read only', status: 'Done', openLabel: 'Task' }));
  expect(html).not.toContain('<button');
  expect(html).toContain('Read only');
});

it('uses one opening target for the whole notification, including its icon', () => {
  const html = render(
    createElement(FeedItem, {
      title: 'Title',
      description: 'Body',
      metadata: 'Now',
      icon: 'Icon',
      unread: true,
      openLabel: 'Open notice',
      onOpen() {},
    }),
  );
  expect(html.match(/<button\b/g)).toHaveLength(1);
  expect(html).toMatch(/<button[^>]*aria-label="Open notice"[^>]*>[\s\S]*Icon[\s\S]*Body[\s\S]*<\/button>/);
});
