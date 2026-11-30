import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = typeof next === 'function' ? next(state.hooks[index]) : next;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = { current: initial };
    return state.hooks[index];
  },
}));

import { useDialogChoice } from './use-dialog-choice';

const run = vi.fn();
const render = () => {
  state.cursor = 0;
  return useDialogChoice<'library' | 'camera', string>(run);
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  run.mockReset();
});

it('starts hidden and shows while the dialog is open', () => {
  expect(render().dialog.visible).toBe(false);
  render().open('item-1');
  expect(render().dialog.visible).toBe(true);
});

it('runs the choice only after the dialog reports it has finished closing', () => {
  render().open('item-1');
  render().choose('library');
  expect(render().dialog.visible).toBe(false);
  expect(run).not.toHaveBeenCalled();
  render().dialog.onDismissed();
  expect(run).toHaveBeenCalledOnce();
  expect(run).toHaveBeenCalledWith('library', 'item-1');
});

it('runs a choice once even when the dialog reports closing again', () => {
  render().open('item-1');
  render().choose('camera');
  render().dialog.onDismissed();
  render().dialog.onDismissed();
  expect(run).toHaveBeenCalledOnce();
});

it('ignores a second tap while the first choice waits for the dialog to close', () => {
  render().open('item-1');
  render().choose('library');
  render().choose('camera');
  render().dialog.onDismissed();
  expect(run).toHaveBeenCalledOnce();
  expect(run).toHaveBeenCalledWith('library', 'item-1');
});

it('runs nothing when the dialog is closed without a choice', () => {
  render().open('item-1');
  render().dialog.onClose();
  expect(render().dialog.visible).toBe(false);
  render().dialog.onDismissed();
  expect(run).not.toHaveBeenCalled();
});

it('forgets a choice when the dialog is closed before it finished closing', () => {
  render().open('item-1');
  render().choose('library');
  render().dialog.onClose();
  render().dialog.onDismissed();
  expect(run).not.toHaveBeenCalled();
});

it('ignores a choice while the dialog is closed', () => {
  render().choose('library');
  render().dialog.onDismissed();
  expect(run).not.toHaveBeenCalled();
});

it('reopens for a new context after a choice has run', () => {
  render().open('item-1');
  render().choose('library');
  render().dialog.onDismissed();
  render().open('item-2');
  render().choose('camera');
  render().dialog.onDismissed();
  expect(run).toHaveBeenLastCalledWith('camera', 'item-2');
});
