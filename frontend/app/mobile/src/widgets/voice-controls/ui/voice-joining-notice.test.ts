import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@di/ui', () => ({ Spinner: 'Spinner', Stack: 'Stack', Text: 'Text' }));
vi.mock('../../../shared/lib', () => ({ useMobileText: () => ({ t: (key: string) => key }) }));
import { VoiceJoiningNotice } from './voice-joining-notice';

type Element = { type: unknown; props: Record<string, unknown> };
function find(node: ReactNode | unknown, type: string): Element | undefined {
  if (Array.isArray(node)) return node.map((child) => find(child, type)).find(Boolean);
  if (typeof node !== 'object' || node === null) return undefined;
  const element = node as Element;
  return element.type === type ? element : find(element.props?.children, type);
}

describe('the notice shown while the walkie-talkie is being joined', () => {
  const notice = VoiceJoiningNotice() as unknown as Element;

  it('shows a spinner and says the walkie-talkie is connecting, so an empty channel is not mistaken for broken', () => {
    expect(find(notice, 'Spinner')?.props.size).toBe('large');
    expect(find(notice, 'Text')?.props.children).toBe('Đang kết nối bộ đàm…');
  });

  it('is announced politely to a screen reader without taking the focus', () => {
    expect(notice.props.accessibilityLiveRegion).toBe('polite');
  });
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
