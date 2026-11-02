import * as React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  priceReviewRequired: true,
  quote: {
    data: { total: 13500, items: [{ itemId: 'water', lineTotal: 13500 }] },
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  },
}));

vi.mock('react', async (original) => ({
  ...(await original<typeof React>()),
  useEffect: vi.fn(),
  useLayoutEffect: vi.fn(),
  useRef: () => ({ current: null }),
  useState: (initial: unknown) =>
    initial === false
      ? [fixture.priceReviewRequired, (value: boolean) => (fixture.priceReviewRequired = value)]
      : [initial, vi.fn()],
}));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => fixture.quote }));
vi.mock('@di/ui', () => ({
  // The submit-time engine, reduced to its contract: a press with a problem never runs the action.
  useForm: ({ errors }: { errors: Record<string, string | undefined> }) => ({
    scope: { register: () => () => undefined },
    error: () => undefined,
    submit: (onValid: () => void) => {
      if (!Object.values(errors).some(Boolean)) onValid();
    },
  }),
  ...Object.fromEntries(
    [
      'MobileSubHeader',
      'Button',
      'Card',
      'ChevronRight',
      'ContentActionCard',
      'FieldGroup',
      'FormScope',
      'Input',
      'Label',
      'SelectionCard',
      'Text',
      'ToastNotice',
      'Trash2',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
}));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@di/ui/paged-text.web', () => ({ PagedText: 'PagedText' }));
vi.mock('@di/ui/service-state.web', () => ({ ServiceStateIllustration: 'ServiceStateIllustration' }));
vi.mock('@/shared/platform', () => ({
  useElementSize: () => ({ height: 200, ref: vi.fn() }),
  useGuestViewport: () => ({ height: 568, width: 320 }),
}));
vi.mock('@/shared/lib', () => ({
  describeRequestError: () => null,
  formatPrice: String,
  useGuestText: () => ({ t: (key: string) => key, locale: 'vi', message: String }),
}));
vi.mock('@repo/features/place-guest-order', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  guestCartIssues: () => [],
}));
vi.mock('@repo/entities/guest-minimart', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  guestOrderPreviewQueryOptions: () => ({}),
}));
vi.mock('./minimart-pagination', () => ({
  MinimartPagination: 'MinimartPagination',
  useMinimartPage: () => ({ page: 0, previous: vi.fn(), next: vi.fn() }),
}));

import { MinimartCheckout } from './minimart-checkout';

// Next preserves JSX; this workspace's unit transform uses React's classic runtime.
vi.stubGlobal('React', React);

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.action)]
      : [];
const submit = vi.fn(() => Promise.resolve());
const onFormChange = vi.fn();
const render = (form: { settlement: 'CASH' | 'ROOM' | null; note: string } = { settlement: 'CASH', note: 'No ice' }) =>
  nodes(
    MinimartCheckout({
      dependencies: { submission: { submit } } as unknown as Parameters<typeof MinimartCheckout>[0]['dependencies'],
      catalog: [],
      knownItems: new Map(),
      selection: {},
      cart: { water: 1 },
      onCartChange: vi.fn(),
      onBack: vi.fn(),
      state: { pending: false, error: null } as Parameters<typeof MinimartCheckout>[0]['state'],
      form,
      onFormChange,
    }),
  );
const action = (label: string, form?: Parameters<typeof render>[0]) =>
  render(form).find((node) => node.type === 'Button' && node.props.children === label)!;

beforeEach(() => {
  submit.mockClear();
  onFormChange.mockClear();
  fixture.priceReviewRequired = true;
  fixture.quote.isFetching = false;
  fixture.quote.isError = false;
});

it('requires a separate deliberate purchase after acknowledging the new quoted price', () => {
  const acknowledge = action('Đã xem giá mới');
  expect(acknowledge.props.disabled).toBe(false);
  (acknowledge.props.onPress as () => void)();
  expect(submit).not.toHaveBeenCalled();

  const confirm = action('Xác nhận mua');
  expect(confirm.props.disabled).toBe(false);
  (confirm.props.onPress as () => void)();
  expect(submit).toHaveBeenCalledExactlyOnceWith({
    settlement: 'CASH',
    note: 'No ice',
    items: [{ itemId: 'water', qty: 1 }],
    expectedTotal: 13500,
  });
});

it.each(['isFetching', 'isError'] as const)('does not enable price acknowledgment while the quote is %s', (status) => {
  fixture.quote[status] = true;
  expect(action('Đã xem giá mới').props.disabled).toBe(true);
  expect(submit).not.toHaveBeenCalled();
});

it('keeps Xác nhận mua pressable without a payment method and does not place the order', () => {
  fixture.priceReviewRequired = false;
  const confirm = action('Xác nhận mua', { settlement: null, note: '' });
  expect(confirm.props.disabled).toBe(false);
  (confirm.props.onPress as () => void)();
  expect(submit).not.toHaveBeenCalled();
});

it('takes the optional note inline in the checkout body instead of opening a popup', () => {
  const tree = render({ settlement: 'CASH', note: 'No ice' });
  const note = tree.find((node) => node.type === 'Input' && node.props.id === 'minimart-note')!;
  expect(note.props).toMatchObject({ render: 'textarea', value: 'No ice', maxLength: 500 });
  expect(tree.some((node) => node.type === 'Label' && node.props.htmlFor === 'minimart-note')).toBe(true);
  // Typing is in place: the note never has a summary button, an editing dialog or a "Xong" button.
  const labels = tree.flatMap((node) => [node.props.accessibilityLabel, node.props.title, node.props.children]);
  expect(labels).not.toContain('Ghi chú cho nhân viên');
  expect(labels).not.toContain('Thêm ghi chú');
  expect(labels).not.toContain('Xong');

  (note.props.onChangeText as (value: string) => void)('Ít đá');
  expect(onFormChange).toHaveBeenCalledExactlyOnceWith({ settlement: 'CASH', note: 'Ít đá' });
});

it('scrolls the checkout body when the keyboard leaves little room instead of collapsing it', () => {
  const body = render().find((node) => node.props['data-testid'] === 'minimart-checkout-body')!;
  expect(body.props).toMatchObject({ flex: 1, minHeight: 0, style: { overflowY: 'auto' } });
});
