import { beforeEach, describe, expect, it, vi } from 'vitest';

const slots = vi.hoisted(() => ({ cursor: 0, values: [] as unknown[] }));
vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const index = slots.cursor++;
    if (!(index in slots.values)) slots.values[index] = typeof initial === 'function' ? initial() : initial;
    return [
      slots.values[index],
      (next: unknown) => {
        slots.values[index] = typeof next === 'function' ? next(slots.values[index]) : next;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = slots.cursor++;
    if (!(index in slots.values)) slots.values[index] = { current: initial };
    return slots.values[index];
  },
  useCallback: (callback: unknown) => callback,
}));
import { useToastQueue } from './toast-queue';

/** One render of the queue, as the provider reads it. */
const render = () => {
  slots.cursor = 0;
  return useToastQueue();
};
const messages = () => render().entries.map((entry) => entry.message);

beforeEach(() => {
  slots.cursor = 0;
  slots.values = [];
});

describe('toasts on screen', () => {
  it('lists a shown toast, replaces one with the same id and ignores an empty message', () => {
    render().show({ message: 'Một', id: 'a' });
    render().show({ message: 'Hai', id: 'b' });
    render().show({ message: 'Ba', id: 'a' });
    render().show({ message: '   ' });
    expect(messages()).toEqual(['Hai', 'Ba']);
  });

  it('removes a dismissed toast at once', () => {
    render().show({ message: 'Một', id: 'a' });
    render().dismiss('a');
    expect(messages()).toEqual([]);
  });
});

describe('an event the user closed', () => {
  const failure = new Error('voice unavailable');

  it('stays closed when the same error object is shown again, as a screen that mounted again would', () => {
    const shown = { message: 'Chưa vào được kênh', id: 'screen-1', event: failure };
    render().show(shown);
    const [entry] = render().entries;
    render().answer(entry!);
    render().dismiss('screen-1');
    render().show({ ...shown, id: 'screen-2' });
    render().show(shown);
    expect(messages()).toEqual([]);
  });

  it('shows again for a different error object, which is a new failure', () => {
    const shown = { message: 'Chưa vào được kênh', id: 'screen', event: failure };
    render().show(shown);
    render().answer(render().entries[0]!);
    render().dismiss('screen');
    render().show({ ...shown, event: new Error('voice unavailable') });
    expect(messages()).toEqual(['Chưa vào được kênh']);
  });

  it('answers only the event that was closed', () => {
    const other = new Error('roster');
    render().show({ message: 'Một', id: 'a', event: failure });
    render().answer(render().entries[0]!);
    render().show({ message: 'Hai', id: 'b', event: other });
    expect(messages()).toEqual(['Một', 'Hai']);
  });

  it('is only remembered once the user closes it: leaving the screen or running out of time is not an answer', () => {
    render().show({ message: 'Một', id: 'a', event: failure });
    render().dismiss('a');
    render().show({ message: 'Một', id: 'a', event: failure });
    expect(messages()).toEqual(['Một']);
  });

  it.each([undefined, 'COMMUNICATION_VOICE_UNAVAILABLE', 42])(
    'cannot tell one %s from another, so closing a toast without an error object answers nothing',
    (event) => {
      render().show({ message: 'Một', id: 'a', event });
      render().answer(render().entries[0]!);
      render().dismiss('a');
      render().show({ message: 'Một', id: 'a', event });
      expect(messages()).toEqual(['Một']);
    },
  );
});

it('keeps a dismissed ended notice closed when its producer remounts', () => {
  const endedEvent = {};
  const mount = (id: string) => render().show({ id, message: 'Đã rời bộ đàm', event: endedEvent });
  mount('first-screen');
  const entry = render().entries[0]!;
  render().answer(entry);
  render().dismiss(entry.id);
  mount('remounted-screen');
  expect(messages()).toEqual([]);
  render().show({ message: 'Đã rời bộ đàm', event: {} });
  expect(messages()).toEqual(['Đã rời bộ đàm']);
});
