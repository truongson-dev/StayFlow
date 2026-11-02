import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], setters: [] as ((next: unknown) => void)[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useCallback: (callback: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = callback;
    return state.hooks[index];
  },
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = initial;
    state.setters[index] ??= (next: unknown) => {
      state.hooks[index] = next;
    };
    return [state.hooks[index], state.setters[index]];
  },
}));

import { useInboxFilter } from './use-inbox-filter';

const render = () => {
  state.cursor = 0;
  return useInboxFilter();
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.setters = [];
});

it('starts closed, on the unread notifications', () => {
  const inbox = render();
  expect(inbox.open).toBe(false);
  expect(inbox.unreadOnly).toBe(true);
});

it('switches between the unread notifications and the whole inbox', () => {
  render().setOpen(true);
  render().setUnreadOnly(false);
  expect(render().unreadOnly).toBe(false);
  render().setUnreadOnly(true);
  expect(render().unreadOnly).toBe(true);
});

it('starts on the unread notifications again each time the panel opens', () => {
  render().setOpen(true);
  render().setUnreadOnly(false);
  render().setOpen(false);
  expect(render().unreadOnly).toBe(false);
  render().setOpen(true);
  const inbox = render();
  expect(inbox.open).toBe(true);
  expect(inbox.unreadOnly).toBe(true);
});

it('keeps both callback identities across filter and open changes', () => {
  const first = render();
  first.setOpen(true);
  first.setUnreadOnly(false);
  const next = render();
  expect(next.setOpen).toBe(first.setOpen);
  expect(next.setUnreadOnly).toBe(first.setUnreadOnly);
});
