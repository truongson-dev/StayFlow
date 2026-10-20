import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = typeof initial === 'function' ? initial() : initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = typeof next === 'function' ? next(state.hooks[index]) : next;
      },
    ];
  },
}));

import { useForm } from './use-form';
import { formArray, type FormOptions } from './submit-validation';

type Field = 'code' | 'name';
const order = ['code', 'name'] as const;
const render = (options: Omit<FormOptions<Field>, 'order'>) => {
  state.cursor = 0;
  return useForm<Field>({ order, ...options });
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
});

it('shows no client error before the first attempt', () => {
  const form = render({ errors: { code: 'Too short' } });
  expect(form.attempted).toBe(false);
  expect(form.errors).toEqual({});
  expect(form.invalid).toEqual([]);
});

it('reveals every error and focuses the first invalid field on an attempt without saving', () => {
  const onValid = vi.fn();
  const focusCode = vi.fn();
  const focusName = vi.fn();
  let form = render({ errors: { name: 'Enter a name', code: 'Too short' } });
  form.scope.register('code', { focus: focusCode });
  form.scope.register('name', { focus: focusName });
  form.submit(onValid);
  expect(onValid).not.toHaveBeenCalled();
  expect(focusCode).toHaveBeenCalledOnce();
  expect(focusName).not.toHaveBeenCalled();
  form = render({ errors: { name: 'Enter a name', code: 'Too short' } });
  expect(form.attempted).toBe(true);
  expect(form.invalid).toEqual(['code', 'name']);
  expect(form.error('name')).toBe('Enter a name');
});

it('clears a field error live once it is corrected and saves a valid draft', () => {
  const onValid = vi.fn();
  render({ errors: { code: 'Too short' } }).submit(onValid);
  const corrected = render({ errors: {} });
  expect(corrected.errors).toEqual({});
  corrected.submit(onValid);
  expect(onValid).toHaveBeenCalledOnce();
});

it('keeps a server field error until that field is edited', () => {
  const server = { field: 'code' as const, message: 'Code taken' };
  render({ errors: {}, values: { code: 'A1', name: 'x' } }).submit(() => undefined);
  expect(render({ errors: {}, values: { code: 'A1', name: 'y' }, server }).error('code')).toBe('Code taken');
  expect(render({ errors: {}, values: { code: 'A2', name: 'y' }, server }).error('code')).toBeUndefined();
});

it('ignores a submit while a request is in flight', () => {
  const onValid = vi.fn();
  const form = render({ errors: { code: 'Too short' }, busy: true });
  form.submit(onValid);
  expect(onValid).not.toHaveBeenCalled();
  expect(render({ errors: { code: 'Too short' } }).attempted).toBe(false);
});

it('reset hides errors again', () => {
  render({ errors: { code: 'Too short' } }).submit(() => undefined);
  render({ errors: { code: 'Too short' } }).reset();
  expect(render({ errors: { code: 'Too short' } }).errors).toEqual({});
});

it('focuses a field that a new server problem names, once', () => {
  const focusCode = vi.fn();
  const form = render({ errors: {} });
  form.scope.register('code', { focus: focusCode });
  form.submit(() => undefined);
  const server = [{ field: 'code' as const, message: 'Code taken' }, { message: 'Try later' }];
  const after = render({ errors: {}, server });
  render({ errors: {}, server });
  expect(focusCode).toHaveBeenCalledOnce();
  expect(after.error('code')).toBe('Code taken');
  expect(after.formError).toBe('Try later');
});

it('does not refocus a server problem that each render rebuilds as a new object', () => {
  const focusCode = vi.fn();
  render({ errors: {}, values: { code: 'A1', name: '' } }).scope.register('code', { focus: focusCode });
  render({ errors: {}, values: { code: 'A1', name: '' } }).submit(() => undefined);
  const refused = (name: string) =>
    render({ errors: {}, values: { code: 'A1', name }, server: { field: 'code', message: 'Code taken' } });
  refused('');
  // Typing in another field re-renders with a fresh problem object each time.
  for (const name of ['J', 'Jo', 'Joe']) expect(refused(name).error('code')).toBe('Code taken');
  expect(focusCode).toHaveBeenCalledOnce();
});

it('focuses a server problem again when it returns after being cleared', () => {
  const focusCode = vi.fn();
  render({ errors: {}, values: { code: 'A1' } }).scope.register('code', { focus: focusCode });
  render({ errors: {}, values: { code: 'A1' } }).submit(() => undefined);
  render({ errors: {}, values: { code: 'A1' }, server: { field: 'code', message: 'Code taken' } });
  render({ errors: {}, values: { code: 'A1' }, server: null });
  render({ errors: {}, values: { code: 'A1' }, server: { field: 'code', message: 'Code taken' } });
  expect(focusCode).toHaveBeenCalledTimes(2);
});

it('does not focus a server problem whose field no longer holds the submitted value', () => {
  const focusCode = vi.fn();
  render({ errors: {}, values: { code: 'A1' } }).scope.register('code', { focus: focusCode });
  render({ errors: {}, values: { code: 'A1' } }).submit(() => undefined);
  // The refusal arrives after the person already changed the code.
  render({ errors: {}, values: { code: 'A2' }, server: { field: 'code', message: 'Code taken' } });
  expect(focusCode).not.toHaveBeenCalled();
});

it('validates only the listed fields on a partial submit', () => {
  const onValid = vi.fn();
  render({ errors: { name: 'Enter a name' } }).submit(onValid, { only: ['code'] });
  expect(onValid).toHaveBeenCalledOnce();
  const form = render({ errors: { name: 'Enter a name' } });
  expect(form.error('name')).toBeUndefined();
});

it('reveals a field and retries focus when it is not registered yet', () => {
  const reveal = vi.fn();
  const focusName = vi.fn();
  const form = render({ errors: { name: 'Enter a name' }, reveal });
  reveal.mockImplementation(() => form.scope.register('name', { focus: focusName }));
  form.submit(() => undefined);
  expect(reveal).toHaveBeenCalledWith('name');
  expect(focusName).toHaveBeenCalledOnce();
});

it('shows a sub-form error once its parent form is attempted', () => {
  const parent = render({ errors: {} });
  parent.submit(() => undefined);
  const attemptedParent = render({ errors: {} });
  state.cursor = 10;
  const child = useForm<'phone'>({
    errors: { phone: 'Enter a phone' },
    order: ['phone'],
    parent: { form: attemptedParent as never, field: 'guest' },
  });
  expect(child.error('phone')).toBe('Enter a phone');
});

describe('wizard steps', () => {
  type Step = 'rooms' | 'people' | 'review';
  const stepOrder = ['rooms', 'people', 'review'] as const;
  const wizard = (current: Step, errors: Partial<Record<Field, string>>, onStep = vi.fn(), busy = false) => {
    state.cursor = 0;
    return useForm<Field, Step>({
      order,
      errors,
      busy,
      steps: { order: stepOrder, current, onStep, fields: { rooms: ['code'], people: ['name'], review: [] } },
    });
  };

  it('next validates only the current step and stays on it when invalid', () => {
    const onStep = vi.fn();
    wizard('rooms', { code: 'Pick a room', name: 'Enter a name' }, onStep).next();
    expect(onStep).not.toHaveBeenCalled();
    const form = wizard('rooms', { code: 'Pick a room', name: 'Enter a name' }, onStep);
    expect(form.error('code')).toBe('Pick a room');
    expect(form.error('name')).toBeUndefined();
    expect(form.stepInvalid('people')).toBe(true);
  });

  it('next moves on from a valid step without revealing later errors', () => {
    const onStep = vi.fn();
    wizard('rooms', { name: 'Enter a name' }, onStep).next();
    expect(onStep).toHaveBeenCalledWith('people');
    expect(wizard('people', { name: 'Enter a name' }, onStep).error('name')).toBeUndefined();
  });

  it('jumping forward stops at the first step with a problem; back is free', () => {
    const onStep = vi.fn();
    wizard('rooms', { name: 'Enter a name' }, onStep).wizard.onChange(3);
    expect(onStep).toHaveBeenCalledWith('people');
    expect(onStep).not.toHaveBeenCalledWith('review');
    onStep.mockClear();
    wizard('review', {}, onStep).wizard.onChange(1);
    expect(onStep).toHaveBeenCalledWith('rooms');
  });

  it('final submit moves to the step of the first problem', () => {
    const onStep = vi.fn();
    const onValid = vi.fn();
    wizard('review', { name: 'Enter a name' }, onStep).submit(onValid);
    expect(onValid).not.toHaveBeenCalled();
    expect(onStep).toHaveBeenCalledWith('people');
  });

  it('locks every step only while busy', () => {
    expect(wizard('rooms', { code: 'x' }).wizard.disabledSteps).toEqual([]);
    expect(wizard('rooms', {}, vi.fn(), true).wizard.disabledSteps).toEqual([1, 2, 3]);
    expect(wizard('people', {}).wizard.step).toBe(2);
  });
});

it('names repeated sub-forms in visual order', () => {
  const guests = formArray('guests', ['a', 'b'], ['name', 'phone'] as const);
  expect(guests.order).toEqual(['guests.a.name', 'guests.a.phone', 'guests.b.name', 'guests.b.phone']);
  expect(guests.name('b', 'phone')).toBe('guests.b.phone');
});
