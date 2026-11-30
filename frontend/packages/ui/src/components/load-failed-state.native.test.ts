import { createElement, type PropsWithChildren } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';

const { pressed } = vi.hoisted(() => ({ pressed: [] as Array<() => void> }));
vi.mock('tamagui', () => ({
  YStack: ({ children, role }: PropsWithChildren<{ role?: string }>) => createElement('view', { role }, children),
}));
vi.mock('./typography', () => ({ Text: ({ children }: PropsWithChildren) => createElement('text', null, children) }));
vi.mock('./button', () => ({
  Button: ({ children, onPress }: PropsWithChildren<{ onPress(): void }>) => {
    pressed.push(onPress);
    return createElement('button', null, children);
  },
}));

import { LoadFailedState } from './empty-state';

beforeEach(() => {
  pressed.length = 0;
});

it('renders the failed-load state with native primitives and retries on press (R7-console-02)', () => {
  const onRetry = vi.fn();
  const markup = renderToStaticMarkup(createElement(LoadFailedState, { message: 'Chưa tải được tồn kho.', onRetry }));
  expect(markup).toBe('<view role="status"><text>Chưa tải được tồn kho.</text><button>Thử lại</button></view>');
  expect(pressed).toHaveLength(1);
  pressed[0]!();
  expect(onRetry).toHaveBeenCalledOnce();
});
