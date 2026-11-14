import { createElement, type PropsWithChildren } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';

const modal = vi.hoisted(() => ({ requestClose: undefined as (() => void) | undefined }));
vi.mock('react-native', () => ({
  Modal: ({ onRequestClose, children }: PropsWithChildren<{ onRequestClose: () => void }>) => {
    modal.requestClose = onRequestClose;
    return createElement('modal', null, children);
  },
  Pressable: ({ children }: PropsWithChildren) => createElement('pressable', null, children),
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: PropsWithChildren) => createElement('safe', null, children),
}));
vi.mock('@di/ui', () => ({
  YStack: ({ children, backgroundColor }: PropsWithChildren<{ backgroundColor?: string }>) =>
    createElement('view', backgroundColor ? { 'data-background': backgroundColor } : null, children),
}));

import { PickerPopover } from './picker-popover.native';

const render = (onDismiss: () => void, onBack?: () => boolean, surfaceTone?: 'default' | 'white') =>
  renderToStaticMarkup(
    createElement(PickerPopover, {
      open: true,
      anchor: { current: null },
      label: 'Ngày',
      onDismiss,
      onBack,
      surfaceTone,
      children: null,
    }),
  );

beforeEach(() => {
  modal.requestClose = undefined;
});

it('goes back a step on the Android back button and keeps the sheet open', () => {
  const onDismiss = vi.fn();
  render(onDismiss, () => true);
  modal.requestClose!();
  expect(onDismiss).not.toHaveBeenCalled();
});

it('closes the sheet when there is no step to go back to, or no step handler at all', () => {
  const onDismiss = vi.fn();
  render(onDismiss, () => false);
  modal.requestClose!();
  expect(onDismiss).toHaveBeenCalledTimes(1);
  render(onDismiss);
  modal.requestClose!();
  expect(onDismiss).toHaveBeenCalledTimes(2);
});

it('paints the white sheet through the bottom safe area', () => {
  const markup = render(vi.fn(), undefined, 'white');

  expect(markup).toContain('data-background="$surfaceWhiteThemed"><safe><view data-background="$surfaceWhiteThemed">');
});
