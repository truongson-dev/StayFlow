import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { UIProvider } from '../index';
import { ChoiceField } from './choice-field.web';

it('labels the popover select with the shared field label and a required mark', () => {
  const markup = renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(ChoiceField, {
        label: 'Nguồn đặt',
        required: true,
        value: 'DIRECT',
        options: [
          { value: 'DIRECT', label: 'Trực tiếp' },
          { value: 'ZALO', label: 'Zalo' },
        ],
        onValueChange: () => undefined,
      }),
    ),
  );
  const id = /<button[^>]*\sid="([^"]+)"/.exec(markup)?.[1];
  expect(id).toBeTruthy();
  expect(markup).toContain(`for="${id}"`);
  expect(markup).toContain('role="combobox"');
  expect(markup).toContain('aria-label="Nguồn đặt"');
  expect(markup).toContain('Trực tiếp');
  expect(markup).toContain(' *');
  expect(markup).not.toContain('<select');
});
