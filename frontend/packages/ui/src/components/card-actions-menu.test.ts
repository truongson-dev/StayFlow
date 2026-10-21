import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../index';
import { CardActionsMenu } from './card-actions-menu.web';

const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element));

describe('CardActionsMenu', () => {
  it('renders plain actions as menu items', () => {
    const markup = render(
      createElement(CardActionsMenu, { label: 'Actions', options: [{ label: 'Edit', onSelect: () => {} }] }),
    );
    expect(markup).toContain('role="menu"');
    expect(markup).toContain('role="menuitem"');
    expect(markup).not.toContain('aria-checked');
  });

  it('renders a single-choice menu with the checked item and its language', () => {
    const markup = render(
      createElement(CardActionsMenu, {
        label: 'Language',
        options: [
          { label: 'Tiếng Việt', lang: 'vi', selected: true, onSelect: () => {} },
          { label: 'English', lang: 'en', selected: false, onSelect: () => {} },
        ],
      }),
    );
    expect(markup.match(/role="menuitemradio"/g)).toHaveLength(2);
    expect(markup.match(/aria-checked="(true|false)"/g)).toEqual(['aria-checked="true"', 'aria-checked="false"']);
    expect(markup).toContain('<span lang="vi">Tiếng Việt</span>');
    expect(markup).toContain('<span lang="en">English</span>');
  });
});
