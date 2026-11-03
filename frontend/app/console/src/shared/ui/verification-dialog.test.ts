import { expect, it, vi } from 'vitest';

// The dialog is called as a plain function: its form state starts fresh and its code ref is a plain box.
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, () => {}],
}));
vi.mock('@di/ui', async () => ({
  ...(await vi.importActual<object>('@di/ui')),
  ...Object.fromEntries(['ToastNotice', 'Button', 'Text', 'InputOTP', 'VerifyCodeButton'].map((name) => [name, name])),
}));
vi.mock('@di/ui/desktop.web', () => ({ DesktopOverlay: 'DesktopOverlay' }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (key: string) => key }) }));
import { VerificationDialog } from './verification-dialog';

type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];

it('says the code is being verified only while the caller confirms it, not for other busy work', () => {
  for (const [busy, confirming] of [
    [false, false],
    [true, false],
    [true, true],
  ] as const) {
    const action = nodes(
      VerificationDialog({
        title: 'Lưu kết nối MISA',
        description: '',
        verifying: true,
        hasProof: true,
        busy,
        confirming,
        code: '004219',
        onCodeChange: () => {},
        codeLabel: 'Mã xác minh',
        confirmLabel: 'Xác nhận',
        requestLabel: 'Gửi mã xác minh',
        onConfirm: () => {},
        onRequestCode: () => {},
        onClose: () => {},
      }),
    ).find((node) => node.type === 'VerifyCodeButton')!;
    expect(action.props).toMatchObject({ verifying: confirming, disabled: busy });
  }
});
