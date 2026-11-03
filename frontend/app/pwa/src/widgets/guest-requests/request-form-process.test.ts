import * as React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

// The form is called as a function: state setters do nothing and effects run only when a test runs them.
const hooks = vi.hoisted(() => ({ effects: [] as (() => void)[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useEffect: (effect: () => void) => {
    hooks.effects.push(effect);
  },
}));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'Bed',
      'ConciergeBell',
      'Layers',
      'MessageSquareText',
      'Package',
      'Settings',
      'Siren',
      'SlidersHorizontal',
      'MobileSubHeader',
      'Button',
      'SoftPagination',
      'ContentActionCard',
      'Eye',
      'Image',
      'Images',
      'Input',
      'Label',
      'Send',
      'Text',
      'Video',
      'X',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
  useForm: () => ({
    error: () => undefined,
    reset: vi.fn(),
    submit: vi.fn(),
    scope: { register: () => () => undefined },
  }),
}));
vi.mock('@di/ui/attachment-picker.web', () => ({ AttachmentPicker: 'AttachmentPicker' }));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@di/ui/media-viewer.web', () => ({ MediaViewer: 'MediaViewer' }));
vi.mock('@di/ui/paged-text.web', () => ({ PagedText: 'PagedText' }));
vi.mock('@di/ui/select-popover.web', () => ({ SelectPopover: 'SelectPopover' }));
vi.mock('@/shared/lib', () => ({ useGuestText: () => ({ t: (key: string) => key, message: String, locale: 'vi' }) }));
vi.mock('@/shared/platform', () => ({
  useGuestViewport: () => ({ height: 600, width: 390 }),
  createAttachmentPreview: vi.fn(),
  filesFromInput: vi.fn(() => []),
}));
vi.stubGlobal('React', React);

import { RequestForm } from './request-form';

type Rendered = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const isRendered = (value: unknown): value is Rendered =>
  typeof value === 'object' && value !== null && 'props' in value;
const nodes = (value: unknown): Rendered[] =>
  Array.isArray(value) ? value.flatMap(nodes) : isRendered(value) ? [value, ...nodes(value.props.children)] : [];

const submission = {
  pending: false,
  createdId: null,
  error: null,
  detail: null,
  submit: vi.fn(),
  reset: vi.fn(),
};
const process = { shown: vi.fn(), begun: vi.fn(), back: vi.fn() };
const onBackToServices = vi.fn();

function render(active: boolean) {
  hooks.effects.length = 0;
  const tree = nodes(RequestForm({ submission, process, onCreated: vi.fn(), onBackToServices, active }));
  for (const effect of hooks.effects) effect();
  const props = (type: unknown) => tree.find((node) => node.type === type)?.props;
  return {
    back: props('MobileSubHeader')?.onBack as () => void,
    pick: props('SelectPopover')?.onValueChange as (value: string) => void,
    type: props('Input')?.onChangeText as (value: string) => void,
  };
}

beforeEach(() => vi.clearAllMocks());

it('tells the process the form is shown, only while it is', () => {
  render(false);
  expect(process.shown).not.toHaveBeenCalled();
  render(true);
  expect(process.shown).toHaveBeenCalledOnce();
});

it('tells the process the guest began at the first category pick and at a keystroke', () => {
  const form = render(true);
  form.pick('house-keeping');
  expect(process.begun).toHaveBeenCalledTimes(1);
  form.type('Thêm khăn');
  expect(process.begun).toHaveBeenCalledTimes(2);
  expect(submission.reset).toHaveBeenCalledTimes(2);
});

it('does not begin for a value that is no category', () => {
  render(true).pick('not-a-category');
  expect(process.begun).not.toHaveBeenCalled();
});

it('tells the process before it leaves for the service list', () => {
  const order: string[] = [];
  process.back.mockImplementation(() => order.push('process'));
  onBackToServices.mockImplementation(() => order.push('screen'));
  render(true).back();
  expect(order).toEqual(['process', 'screen']);
});
