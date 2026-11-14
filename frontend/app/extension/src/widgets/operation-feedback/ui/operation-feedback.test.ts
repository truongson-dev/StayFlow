import { expect, it, vi } from 'vitest';

vi.mock('@di/ui', () => ({
  ToastNotice: 'ToastNotice',
  EmptyState: 'EmptyState',
  LoadFailedState: 'LoadFailedState',
  SoftPagination: 'SoftPagination',
  Button: 'Button',
  Spinner: 'Spinner',
  Text: 'Text',
  XStack: 'XStack',
}));
vi.mock('@/shared/lib', () => ({
  translateUi: (key: string) => key,
  useErrorText: () => () => 'Phiên đăng nhập đã hết hạn.',
  useUiLanguage: () => 'vi',
}));

import { QueryFeedback } from './operation-feedback';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];

it('keeps a failed load as a status line with a retry beside the detailed toast (R7-console-02)', () => {
  const retry = vi.fn();
  const tree = nodes(
    QueryFeedback({ pending: false, error: new Error('401'), failed: 'Chưa tải được đặt phòng.', onRetry: retry }),
  );
  const toast = tree.find((node) => node.type === 'ToastNotice')!;
  expect(toast.props.children).toBe('Phiên đăng nhập đã hết hạn.');
  expect(toast.props.action).toMatchObject({ label: 'Thử lại', onPress: retry });
  const status = tree.find((node) => node.type === 'LoadFailedState')!;
  expect(status.props).toMatchObject({ message: 'Chưa tải được đặt phòng.', onRetry: retry });
});

it('names a failed load generally when the screen gives no subject', () => {
  const tree = nodes(QueryFeedback({ pending: false, error: new Error('500'), onRetry: vi.fn() }));
  expect(tree.find((node) => node.type === 'LoadFailedState')!.props.message).toBe('Chưa tải được dữ liệu.');
});

it('shows no failed state while loading or once loaded', () => {
  expect(nodes(QueryFeedback({ pending: true, error: null, onRetry: vi.fn() })).map((node) => node.type)).not.toContain(
    'LoadFailedState',
  );
  expect(QueryFeedback({ pending: false, error: null, onRetry: vi.fn() })).toBeNull();
});

it('keeps only the toast when a refresh fails over data still on screen', () => {
  const retry = vi.fn();
  const tree = nodes(QueryFeedback({ pending: false, error: new Error('500'), loaded: true, onRetry: retry }));
  expect(tree.find((node) => node.type === 'ToastNotice')!.props.action).toMatchObject({ onPress: retry });
  expect(tree.map((node) => node.type)).not.toContain('LoadFailedState');
});
