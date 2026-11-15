import { expect, it, vi } from 'vitest';
import type { AuthenticationPageProps } from '../model/authentication.types';

// The page is called as a plain function: its form state starts fresh and effects do not run.
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useEffect: () => undefined,
  useRef: (initial: unknown) => ({ current: initial }),
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, () => {}],
}));
vi.mock('@di/ui', async () => ({
  ...(await vi.importActual<object>('@di/ui')),
  LoginVerificationPanel: 'LoginVerificationPanel',
}));
vi.mock('@/shared/lib', () => ({
  translateUi: (text: string) => text,
  translateMessage: (message: { key: string }) => message.key,
}));
vi.mock('@/widgets/auth-shell', () => ({ AuthShell: 'AuthShell' }));
import { AuthenticationPage } from './authentication-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const noop = () => {};
const props: AuthenticationPageProps = {
  step: 'verify-login',
  locale: 'vi',
  hotel: { id: 'hotel', name: 'Sông Hàn' },
  fields: {
    email: 'staff@example.test',
    password: '',
    recoveryEmail: '',
    code: '004219',
    newPassword: '',
    confirmation: '',
    rememberEmail: false,
  },
  busy: false,
  verifying: false,
  error: null,
  notice: null,
  helpOpen: false,
  languageOpen: false,
  discardOpen: false,
  resendSeconds: 0,
  otpLength: 6,
  passwordLongEnough: false,
  passwordMatches: false,
  session: null,
  onField: noop,
  onDismissError: noop,
  onSubmit: noop,
  onBack: noop,
  onForgotPassword: noop,
  onResend: noop,
  onChangeEmail: noop,
  onReturnLogin: noop,
  onHelp: noop,
  onLanguageMenu: noop,
  onLocale: noop,
  onDiscard: noop,
  onKeepEditing: noop,
  onSignOut: noop,
  onRetrySession: noop,
};

it('hands the code step whether the sign-in code is being checked, apart from other busy work', () => {
  for (const [busy, verifying] of [
    [false, false],
    [true, false],
    [true, true],
  ] as const) {
    const panel = nodes(AuthenticationPage({ ...props, busy, verifying })).find(
      (node) => node.type === 'LoginVerificationPanel',
    )!;
    expect(panel.props).toMatchObject({ busy, verifying });
  }
});

it('offers the Console beside retry and sign-out to an account that belongs there', () => {
  const session = { identity: undefined, access: undefined, loading: false, failed: true, message: 'Dùng Console' };
  const screen = (extra: Partial<AuthenticationPageProps>) => {
    const page = nodes(AuthenticationPage({ ...props, step: 'session', session, ...extra })).find(
      (node) => typeof node.type === 'function' && node.type.name === 'RecoveryPage',
    )!;
    return nodes((page.type as (props: unknown) => unknown)(page.props));
  };
  const labels = (extra: Partial<AuthenticationPageProps>) =>
    screen(extra).flatMap((node) => (typeof node.props.children === 'string' ? [node.props.children] : []));
  expect(labels({})).toEqual(expect.arrayContaining(['Dùng Console', 'Thử lại', 'Đăng xuất']));
  expect(labels({})).not.toContain('Mở Console');
  const onOpenConsole = vi.fn();
  expect(labels({ onOpenConsole })).toEqual(expect.arrayContaining(['Mở Console', 'Thử lại', 'Đăng xuất']));
  expect(screen({ onOpenConsole }).some((node) => node.props.onPress === onOpenConsole)).toBe(true);
});
