import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { UIProvider } from '../provider';
import { UnderlineChoice } from './underline-choice';

it('is one named group whose chosen view is the only pressed button', () => {
  const markup = renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(UnderlineChoice, {
        label: 'Thu chi & công nợ',
        value: 'debts',
        options: [
          { value: 'cash', label: 'Sổ quỹ' },
          { value: 'debts', label: 'Công nợ' },
        ],
        onValueChange: vi.fn(),
      }),
    ),
  );
  expect(markup).toContain('role="group"');
  expect(markup).toContain('aria-label="Thu chi &amp; công nợ"');
  expect(markup.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(markup.match(/aria-pressed="false"/g)).toHaveLength(1);
});
