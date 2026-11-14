import type * as ReactModule from 'react';
import { expect, it, vi } from 'vitest';

vi.mock('@di/ui', async (original) => ({
  ...(await original<object>()),
  Button: 'Button',
  SvgAsset: 'SvgAsset',
  MobileChatInput: 'MobileChatInput',
  Text: 'Text',
}));
vi.mock('./mobile-sub-header', () => ({ MobileSubHeader: 'MobileSubHeader' }));

import { MobileChatComposer } from './mobile-chat';

it('renders the send action as a themed circular button with a white filled mark', () => {
  const tree = MobileChatComposer({
    value: 'Xin chào',
    onChangeText: vi.fn(),
    onSend: vi.fn(),
    placeholder: 'Nhập tin nhắn',
    labels: { input: 'Nội dung tin nhắn', attach: 'Đính kèm', send: 'Gửi' },
  });
  type Element = ReactModule.ReactElement<{
    accessibilityLabel?: string;
    backgroundColor?: string;
    compactIcon?: boolean;
    borderWidth?: number;
    asset?: { xml?: string };
    width?: number;
    height?: number;
    children?: unknown;
  }>;
  function find(value: unknown, predicate: (element: Element) => boolean): Element | undefined {
    if (Array.isArray(value)) return value.map((child) => find(child, predicate)).find(Boolean);
    if (!value || typeof value !== 'object' || !('props' in value)) return undefined;
    const element = value as Element;
    return predicate(element) ? element : find(element.props.children, predicate);
  }
  const send = find(tree, (element) => element.props.accessibilityLabel === 'Gửi');
  const mark = find(send, (element) => element.type === 'SvgAsset');

  expect(send?.props.compactIcon).toBe(true);
  expect(send?.props.backgroundColor).toBe('$mobileActionLink');
  expect(send?.props.borderWidth).toBe(0);
  expect(mark?.props.width).toBe(24);
  expect(mark?.props.height).toBe(24);
  expect(mark?.props.asset?.xml).toContain('fill="#FFFFFF"');
  expect(mark?.props.asset?.xml).not.toContain('transform="translate');
});
