import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { FormField } from './desktop-patterns';
import { FieldGroup } from './field-group';
import { Form } from './form';
import { createFormFieldRegistry } from './form-scope';
import type { Form as FormModel } from './submit-validation';

const model = (overrides: Partial<FormModel<string, string>> = {}): FormModel<string, string> => ({
  attempted: true,
  errors: {},
  error: () => undefined,
  invalid: [],
  focus: () => undefined,
  scope: createFormFieldRegistry(),
  reset: () => undefined,
  submit: () => undefined,
  busy: false,
  dirty: false,
  next: () => undefined,
  back: () => undefined,
  goTo: () => undefined,
  stepInvalid: () => false,
  lastStep: true,
  wizard: { step: 1, disabledSteps: [], onChange: () => undefined },
  ...overrides,
});
const DISABLED = / disabled=""| aria-disabled="true"/;
const button = (markup: string) => markup.match(/<button[^>]*>/)?.[0] ?? '';
const render = (form: FormModel<string, string>, ...children: ReactNode[]) =>
  renderToStaticMarkup(
    createElement(UIProvider, null, createElement(Form, { form, onSubmit: () => undefined, children })),
  );

it('shows the form error of a named field inline without an error prop', () => {
  const markup = render(
    model({ errors: { code: 'Use 2–40 characters' } }),
    createElement(FormField, { label: 'Code', name: 'code' }),
  );
  const input = markup.match(/<input[^>]*>/)?.[0] ?? '';
  expect(markup).toContain('Use 2–40 characters');
  expect(input).toContain('aria-invalid="true"');
  expect(input).toMatch(/aria-describedby="[^"]+-error"/);
});

it('keeps Submit enabled for an invalid draft', () => {
  const markup = render(
    model({ invalid: ['code'], error: () => 'Required' }),
    createElement(Form.Submit, null, 'Save'),
  );
  expect(button(markup)).not.toMatch(DISABLED);
});

it('disables Submit while busy and shows the busy label', () => {
  const markup = render(model({ busy: true }), createElement(Form.Submit, { busyLabel: 'Saving…' }, 'Save'));
  expect(markup).toContain('Saving…');
  expect(button(markup)).toMatch(DISABLED);
});

it('disables an untouched edit form and a blocked action with its visible reason', () => {
  const clean = render(model(), createElement(Form.Submit, { requireDirty: true }, 'Save'));
  expect(button(clean)).toMatch(DISABLED);
  expect(
    button(render(model({ dirty: true }), createElement(Form.Submit, { requireDirty: true }, 'Save'))),
  ).not.toMatch(DISABLED);
  const blocked = render(
    model({ dirty: true }),
    createElement(Form.Submit, { blocked: 'Needs check-in permission' }, 'Save'),
  );
  const reasonId = blocked.match(/aria-describedby="([^"]+)"/)?.[1];
  expect(blocked).toContain('Needs check-in permission');
  expect(blocked).toContain(`id="${reasonId}"`);
});

it('puts a group error under a non-input value and names the group', () => {
  const markup = render(
    model({ errors: { rooms: 'Choose a room' } }),
    createElement(FieldGroup, { name: 'rooms', label: 'Rooms', children: createElement('span', null, 'list') }),
  );
  expect(markup).toContain('role="group"');
  expect(markup).toContain('aria-label="Rooms"');
  expect(markup).toContain('Choose a room');
  expect(markup).toContain('aria-invalid="true"');
});

it('adds no element for a valid group', () => {
  const markup = render(model(), createElement(FieldGroup, { name: 'rooms', label: 'Rooms', children: 'list' }));
  expect(markup).not.toContain('-error');
});
