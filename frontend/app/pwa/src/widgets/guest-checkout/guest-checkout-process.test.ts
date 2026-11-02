import * as React from 'react';
import { expect, it, vi } from 'vitest';

// The widget is called as a function: state setters are spies and effects are only collected, the test runs them.
const setConfirming = vi.hoisted(() => vi.fn());
const dialog = vi.hoisted(() => ({ open: false, effects: [] as (() => void)[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [dialog.open || initial, setConfirming],
  useEffect: (effect: () => void) => void dialog.effects.push(effect),
  useId: () => 'id',
}));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'Button',
      'Card',
      'CheckCircle',
      'Clipboard',
      'ClipboardPen',
      'Clock',
      'KeyRound',
      'LogOut',
      'Send',
      'Spinner',
      'Text',
      'UnderlineChoice',
      'UserRound',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
}));
vi.mock('@di/ui/progress-steps.web', () => ({ ProgressSteps: 'ProgressSteps' }));
vi.mock('@di/ui/checkin-journey.web', () => ({ CheckinJourneyIllustration: 'CheckinJourneyIllustration' }));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@di/ui/service-state.web', () => ({ ServiceStateIllustration: 'ServiceStateIllustration' }));
vi.mock('@/shared/lib', () => ({ useGuestText: () => ({ t: (text: string) => text, message: String }) }));
vi.mock('@/shared/platform', () => ({ useGuestViewport: () => ({ height: 600, width: 390 }) }));
vi.stubGlobal('React', React);

import { GuestCheckout } from './guest-checkout';

type Rendered = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const isRendered = (value: unknown): value is Rendered =>
  typeof value === 'object' && value !== null && 'props' in value;
const nodes = (value: unknown): Rendered[] =>
  Array.isArray(value) ? value.flatMap(nodes) : isRendered(value) ? [value, ...nodes(value.props.children)] : [];

it('tells the process the confirmation opened at the press that opens it, and nothing else', () => {
  const confirmShown = vi.fn();
  const checkout = {
    pending: false,
    requested: false,
    byReception: false,
    failure: null,
    detail: null,
    request: vi.fn(),
    confirmShown,
  };
  const tree = nodes(GuestCheckout({ checkout }));
  expect(confirmShown).not.toHaveBeenCalled();
  const ask = tree.find((node) => node.type === 'Button' && node.props['aria-haspopup'] === 'dialog');
  (ask?.props.onPress as () => void)();
  expect(setConfirming).toHaveBeenCalledWith(true);
  expect(confirmShown).toHaveBeenCalledOnce();
});

it('tells the process the dialog was dismissed on Hủy, on the dialog close and nothing on confirm', () => {
  const confirmDismissed = vi.fn();
  const request = vi.fn();
  const checkout = {
    pending: false,
    requested: false,
    byReception: false,
    failure: null,
    detail: null,
    request,
    confirmDismissed,
  };
  dialog.open = true;
  const tree = nodes(GuestCheckout({ checkout }));
  const content = tree.find((node) => node.type === 'ContentDialog');
  const buttons = tree.filter((node) => node.type === 'Button');
  const confirm = buttons.find((node) => node.props.onPress === request);
  const cancel = buttons.find((node) => node.props.id === 'id');
  expect(confirm).toBeDefined();
  expect(confirmDismissed).not.toHaveBeenCalled();
  (cancel?.props.onPress as () => void)();
  expect(confirmDismissed).toHaveBeenCalledTimes(1);
  (content?.props.onClose as () => void)();
  expect(confirmDismissed).toHaveBeenCalledTimes(2);
  expect(request).not.toHaveBeenCalled();
  dialog.open = false;
});

it('tells the process the dialog was dismissed when the screen goes away under it, but not when the request was confirmed', () => {
  const confirmDismissed = vi.fn();
  const checkout = {
    pending: false,
    requested: false,
    byReception: false,
    failure: null,
    detail: null,
    request: vi.fn(),
    confirmDismissed,
  };
  dialog.open = true;
  const settle = (state: object, active: boolean) => {
    dialog.effects.length = 0;
    GuestCheckout({ checkout: { ...checkout, ...state }, active });
    dialog.effects.at(-1)?.();
  };
  settle({}, true);
  expect(confirmDismissed).not.toHaveBeenCalled();
  settle({}, false);
  expect(confirmDismissed).toHaveBeenCalledTimes(1);
  settle({ failure: 'unavailable' }, true);
  expect(confirmDismissed).toHaveBeenCalledTimes(2);
  settle({ requested: true }, true);
  expect(confirmDismissed).toHaveBeenCalledTimes(2);
  dialog.open = false;
});
