import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Modal: 'Modal' }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('@di/ui', () => ({
  Bell: 'Bell',
  Button: 'Button',
  Check: 'Check',
  Mic: 'Mic',
  ScrollView: 'ScrollView',
  Smartphone: 'Smartphone',
  Spinner: 'Spinner',
  Stack: 'Stack',
  Text: 'Text',
  ToastNotice: 'ToastNotice',
  ToastScope: 'ToastScope',
  XStack: 'XStack',
}));
vi.mock('../../../shared/lib', () => ({
  markText: (text: string) => text,
  useMobileText: () => ({ t: (key: string) => key, errorText: String }),
}));
import { VoicePermissionSheet } from './voice-permission-sheet';

type Element = { type: unknown; props: Record<string, unknown> };
function find(node: ReactNode | unknown, type: string): Element | undefined {
  if (Array.isArray(node)) return node.map((child) => find(child, type)).find(Boolean);
  if (typeof node !== 'object' || node === null) return undefined;
  const element = node as Element;
  return element.type === type ? element : find(element.props?.children, type);
}

describe('the permission sheet', () => {
  const sheet = () => {
    const onLeave = vi.fn();
    const element = VoicePermissionSheet({
      rows: [{ permission: 'microphone', status: 'denied', required: true, asked: false }],
      pending: null,
      error: null,
      onRequest: vi.fn(),
      onSkip: vi.fn(),
      onLeave,
    }) as unknown as Element;
    return { element, onLeave };
  };

  it('leaves the channel when the system Back closes it, as the Rời kênh button does', () => {
    const { element, onLeave } = sheet();
    expect(element.type).toBe('Modal');
    expect(element.props.onRequestClose).toBe(onLeave);
    expect(find(element, 'Button')).toBeDefined();
  });

  it('asks for a blocked permission by opening the settings, from the first tap', () => {
    const element = VoicePermissionSheet({
      rows: [{ permission: 'microphone', status: 'blocked', required: true, asked: true }],
      pending: null,
      error: null,
      onRequest: vi.fn(),
      onSkip: vi.fn(),
      onLeave: vi.fn(),
    }) as unknown as Element;
    expect(find(element, 'Button')?.props['aria-label']).toBe('Micro: Mở cài đặt');
  });

  /** Every button of the sheet, in the order they are drawn. */
  function buttons(node: ReactNode | unknown): Element[] {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (typeof node !== 'object' || node === null) return [];
    const element = node as Element;
    return [...(element.type === 'Button' ? [element] : []), ...buttons(element.props?.children)];
  }
  const labels = (element: Element) =>
    buttons(element).map((button) => button.props['aria-label'] as string | undefined);
  const sheetOf = (rows: Parameters<typeof VoicePermissionSheet>[0]['rows']) => {
    const onRequest = vi.fn();
    const onSkip = vi.fn();
    const element = VoicePermissionSheet({
      rows,
      pending: null,
      error: null,
      onRequest,
      onSkip,
      onLeave: vi.fn(),
    }) as unknown as Element;
    return { element, onRequest, onSkip };
  };
  const optional = (overrides: { status?: 'denied' | 'blocked'; asked?: boolean } = {}) =>
    sheetOf([
      { permission: 'microphone', status: 'granted', required: true, asked: false },
      {
        permission: 'notifications',
        status: overrides.status ?? 'denied',
        required: false,
        asked: overrides.asked ?? false,
      },
      { permission: 'background', status: 'granted', required: true, asked: false },
    ]);

  it('offers to skip an optional permission nobody has answered yet, and marks it as optional', () => {
    const { element, onSkip, onRequest } = optional();
    expect(labels(element)).toEqual(['Thông báo: Cấp quyền', 'Thông báo: Để sau', undefined]);
    (buttons(element)[1]?.props.onPress as () => void)();
    expect(onSkip).toHaveBeenCalledExactlyOnceWith('notifications');
    expect(onRequest).not.toHaveBeenCalled();
    expect(JSON.stringify(element)).toContain('Không bắt buộc');
  });

  it.each([
    ['already answered', { asked: true }],
    ['blocked', { status: 'blocked' as const }],
  ])('has nothing to skip for an optional permission that is %s', (_name, overrides) => {
    expect(labels(optional(overrides).element).filter((label) => label?.endsWith('Để sau'))).toEqual([]);
  });

  it('lets a row put its action under the text when the two do not fit side by side', () => {
    const { element } = sheetOf([{ permission: 'microphone', status: 'denied', required: true, asked: false }]);
    const row = find(element, 'XStack');
    expect(row?.props.flexWrap).toBe('wrap');
    const [, text, action] = row?.props.children as Element[];
    // The text keeps a floor of its own and takes whatever the action leaves, so a long action label wraps the row
    // instead of squeezing the text into a column of a few letters (a flex basis alone is shrunk, not wrapped).
    expect(text?.props.flex).toBe(1);
    expect(text?.props.minWidth).toBeGreaterThan(0);
    expect(action?.props.marginLeft).toBe('auto');
  });

  it('never offers to skip a required permission, nor calls it optional', () => {
    const { element } = sheetOf([{ permission: 'background', status: 'denied', required: true, asked: false }]);
    expect(labels(element)).toEqual(['Chạy nền: Cấp quyền', undefined]);
    expect(JSON.stringify(element)).not.toContain('Không bắt buộc');
  });
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
