import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { FormField } from './desktop-patterns';
import { ChoiceField } from './choice-field.web';
import { DateField, DateRangeField, Field } from './form-controls';
import { FieldGroup } from './field-group';

const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element));

it('keeps a server field error visible and links it with the input and hint', () => {
  const markup = renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(FormField, {
        label: 'Invoice number',
        error: 'Already recorded',
        hint: 'Check the original invoice',
      }),
    ),
  );
  const input = markup.match(/<input[^>]*>/)?.[0] ?? '';
  const errorId = markup.match(/id="([^"]+-error)"/)?.[1];
  expect(errorId).toBeTruthy();
  expect(input).toContain('aria-invalid="true"');
  expect(input).toContain(errorId!);
  expect(input).toMatch(/aria-describedby="[^"]+-hint [^"]+-error"/);
  expect(markup).toContain('Already recorded');
});

it('does not leave a stale inline error after correction', () => {
  const markup = renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(FormField, {
        label: 'Invoice number',
      }),
    ),
  );
  expect(markup).not.toContain('role="alert"');
  expect(markup).not.toContain('-error');
});

it.each([{ multiline: true }, { options: ['A', 'B'] }])(
  'links persistent errors for non-text input variants %j',
  (variant) => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(FormField, {
          label: 'Field',
          error: 'Correction required',
          ...variant,
        }),
      ),
    );
    const control = markup.match(/<(?:textarea|select)[^>]*>/)?.[0] ?? '';
    const errorId = markup.match(/id="([^"]+-error)"/)?.[1];
    expect(errorId).toBeTruthy();
    expect(control).toContain('aria-invalid="true"');
    expect(control).toContain(`aria-describedby="${errorId}"`);
  },
);

it('keeps inline errors as linked text, not one live region per field', () => {
  const markup = render(createElement(FormField, { label: 'Code', error: 'Use 2–40 characters' }));
  expect(markup).toContain('Use 2–40 characters');
  expect(markup).not.toContain('role="alert"');
});

it('passes required to a Field control and marks the composites invalid with the linked error', () => {
  const field = render(
    createElement(Field, {
      label: 'Name',
      required: true,
      error: 'Enter a name',
      id: 'name',
      children: (control: { id: string; describedBy?: string; invalid: boolean; required: boolean }) =>
        createElement('input', {
          id: control.id,
          'aria-required': control.required,
          'aria-invalid': control.invalid,
          'aria-describedby': control.describedBy,
        }),
    }),
  );
  expect(field).toMatch(/<input[^>]*aria-required="true"[^>]*aria-invalid="true"[^>]*aria-describedby="name-error"/);

  const choice = render(
    createElement(ChoiceField, {
      label: 'Floor',
      required: true,
      error: 'Choose a floor',
      value: '',
      options: [{ value: 'f1', label: 'F1' }],
      onValueChange: () => undefined,
    }),
  );
  const trigger = choice.match(/<button[^>]*role="combobox"[^>]*>/)?.[0] ?? '';
  expect(trigger).toContain('aria-invalid="true"');
  expect(trigger).toContain('aria-required="true"');
  expect(trigger).toMatch(/aria-describedby="[^"]+-error"/);
});

it.each([
  [
    'DateField',
    () =>
      createElement(DateField, {
        label: 'Day',
        value: null,
        onValueChange: () => undefined,
        error: 'Pick a day',
      }),
  ],
  [
    'DateRangeField',
    () =>
      createElement(DateRangeField, {
        label: 'Validity',
        value: null,
        onValueChange: () => undefined,
        error: 'End after start',
      }),
  ],
])('%s forwards invalid and the error id to its trigger', (_name, element) => {
  const markup = render(element() as ReturnType<typeof createElement>);
  const errorId = markup.match(/id="([^"]+-error)"/)?.[1];
  expect(errorId).toBeTruthy();
  expect(markup).toMatch(new RegExp(`aria-describedby="[^"]*${errorId}`));
  expect(markup).toContain('aria-invalid="true"');
});

it('names a field group once: by itself, or by the control it is told carries the name', () => {
  const named = render(createElement(FieldGroup, { name: 'rooms', label: 'Rooms', children: 'list' }));
  expect(named).toMatch(/role="group"[^>]*aria-label="Rooms"/);
  const control = render(
    createElement(FieldGroup, {
      name: 'code',
      label: 'Code',
      control: { current: null },
      children: createElement('input', { 'aria-label': 'Code' }),
    }),
  );
  expect(control).not.toMatch(/role="group"[^>]*aria-label/);
  expect(control).toContain('<input aria-label="Code"/>');
});
