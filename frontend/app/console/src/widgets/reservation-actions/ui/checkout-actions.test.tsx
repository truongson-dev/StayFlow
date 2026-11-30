import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('@di/ui', () => ({ Button: 'Button', Text: 'Text', ToastNotice: 'ToastNotice' }));
vi.mock('@di/ui/desktop.web', () => ({
  CardActionsMenu: 'CardActionsMenu',
  DesktopOverlay: 'DesktopOverlay',
  DesktopOverlayClose: 'DesktopOverlayClose',
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: unknown) => String(value) }),
}));
vi.mock('@/shared/lib', () => ({ requestError: String }));
import { CheckoutActionsMenu } from './checkout-actions';

beforeEach(() => vi.stubGlobal('React', React));
afterEach(() => vi.unstubAllGlobals());

it('names the menu once and offers only the cancellation: the inspection is chosen in the wizard, never confirmed by hand', () => {
  const element = CheckoutActionsMenu({ onCancel: vi.fn() }) as unknown as {
    props: { label: string; options: { label: string; destructive?: boolean }[] };
  };
  expect(element.props).toMatchObject({
    label: 'Thao tác trả phòng',
    options: [{ label: 'Hủy yêu cầu trả phòng', destructive: true }],
  });
  expect(element.props.options).toHaveLength(1);
});
