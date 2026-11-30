import { afterEach, beforeEach, expect, it, vi, type Mock } from 'vitest';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], cleanups: [] as Array<() => void> }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  // Effects run where they are rendered (the focus handles register in one); their cleanups run after each test.
  useEffect: (effect: () => unknown) => {
    const cleanup = effect();
    if (typeof cleanup === 'function') state.cleanups.push(cleanup as () => void);
  },
  useRef: (current: unknown) => ({ current }),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = typeof initial === 'function' ? initial() : initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = typeof next === 'function' ? next(state.hooks[index]) : next;
      },
    ];
  },
}));
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    [
      'ArrowLeft',
      'Button',
      'Input',
      'InputOTP',
      'KeyRound',
      'Label',
      'PasswordInput',
      'Text',
      'ToastNotice',
      'YStack',
    ].map((name) => [name, name]),
  ),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('./authentication.module.css', () => ({ default: {} }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) => key.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)])),
    message: (value: { key: string }) => value.key,
  }),
}));
vi.mock('@/shared/lib', async () => {
  // The root Vitest run has no `@/` alias: the actual helpers load by path, typed by the public index.
  const { requestError, useOtpResend } = await vi.importActual<typeof import('@/shared/lib')>('../../../shared/lib');
  return { requestError, useOtpResend };
});
vi.mock('@/shared/platform', () => ({ takeEmailLinkToken: () => null, onEmailLinkChanged: () => () => undefined }));
vi.mock('@/shared/ui', () => ({ BrandMark: 'BrandMark', LanguageMenu: 'LanguageMenu' }));
import { createSessionStore } from '@repo/entities/session';
import { createRecoverPassword } from '@repo/features/recover-password';
import { createHttpClient } from '@repo/shared/api';
import { PasswordRecoveryForm } from './password-recovery-form';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const words = (value: unknown): string =>
  Array.isArray(value)
    ? value.map(words).join('')
    : typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : value && typeof value === 'object' && 'props' in value
        ? words((value as Node).props.children)
        : '';

const email = 'owner@example.test';
const code = '123456';
const password = 'Owner123';
const refusedCode = 'Mã xác minh không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.';
const focused: string[] = [];
let fetcher: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
let recovery: ReturnType<typeof createRecoverPassword>;
let entrance: 'CONSOLE' | 'ADMIN' = 'ADMIN';
const render = () => {
  state.cursor = 0;
  return nodes(PasswordRecoveryForm({ recovery, type: entrance, onBack: vi.fn() }));
};
const control = (tree: Node[], type: string, id?: string) =>
  tree.filter((node) => node.type === type && (id === undefined || node.props.id === id));
/** Types into the control with this DOM id and returns the tree rendered with the new draft. */
const type = (tree: Node[], controlType: string, id: string, value: string) => {
  (control(tree, controlType, id)[0]!.props.onChangeText as (text: string) => void)(value);
  return render();
};
const submit = (tree: Node[]) =>
  (tree.find((node) => node.type === 'form')!.props.onSubmit as (event: object) => void)({ preventDefault() {} });
const press = (tree: Node[], label: string) =>
  (
    tree.find((node) => node.type === 'Button' && node.props.type === 'button' && words(node).includes(label))!.props
      .onPress as () => void
  )();
const screen = (tree: Node[]) => ({
  codeBoxes: control(tree, 'InputOTP').length,
  passwordInputs: control(tree, 'PasswordInput').length,
  text: words(tree),
});
const reset = () => fetcher.mock.calls.filter((call) => String(call[0]).endsWith('/reset-password'));
const forgot = () => fetcher.mock.calls.filter((call) => String(call[0]).endsWith('/forgot-password'));

/** Asks for the code from the email screen and returns the first code screen. */
async function requestCode() {
  submit(type(render(), 'Input', 'recovery-email', email));
  let tree = render();
  await vi.waitFor(() => expect(control((tree = render()), 'InputOTP')).toHaveLength(1));
  return tree;
}
/** Types the full code and presses Tiếp tục on the code screen. */
const continueWith = (tree: Node[], value = code) => {
  submit(type(tree, 'InputOTP', 'recovery-code', value));
  return render();
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  entrance = 'ADMIN';
  focused.length = 0;
  vi.stubGlobal('document', { getElementById: (id: string) => ({ focus: () => focused.push(id) }) });
  const sessionStore = createSessionStore();
  fetcher = vi.fn(async (input: string) =>
    String(input).endsWith('/forgot-password')
      ? new Response('{"challengeId":"opaque"}', { status: 202 })
      : new Response(null, { status: 204 }),
  );
  recovery = createRecoverPassword({
    client: createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async (url, init) => fetcher(String(url), init),
    }),
    sessionStore,
  });
});

afterEach(() => {
  state.cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.unstubAllGlobals();
});

it('asks for the code alone on the first screen', async () => {
  const first = screen(await requestCode());
  expect(first.codeBoxes).toBe(1);
  expect(first.passwordInputs).toBe(0);
  expect(first.text).toContain('Bước 1/2');
  expect(first.text).toContain('Nhập mã xác minh');
  expect(first.text).toContain(`Nếu tài khoản tồn tại, mã xác minh đã được gửi đến ${email}.`);
  expect(first.text).toContain('Tiếp tục');
});

it('moves to the password screen on a full code, which has no code box and has not sent anything yet', async () => {
  const second = screen(continueWith(await requestCode()));
  expect(second.codeBoxes).toBe(0);
  expect(second.passwordInputs).toBe(2);
  expect(second.text).toContain('Bước 2/2');
  expect(second.text).toContain('Đặt mật khẩu mới');
  expect(second.text).toContain(`Đặt mật khẩu mới cho ${email}.`);
  expect(second.text).toContain('Lưu mật khẩu mới');
  expect(second.text).not.toContain('đã được xác minh');
  expect(reset()).toHaveLength(0);
});

it('stays on the first screen when the code is incomplete, with the problem on the code field', async () => {
  let tree = await requestCode();
  tree = type(tree, 'InputOTP', 'recovery-code', '12345');
  expect(control(tree, 'InputOTP')[0]!.props['aria-invalid']).toBe(false);
  expect(control(tree, 'Button').find((node) => node.props.type === 'submit')!.props.disabled).toBe(false);
  submit(tree);
  tree = render();
  expect(screen(tree).codeBoxes).toBe(1);
  expect(screen(tree).passwordInputs).toBe(0);
  expect(control(tree, 'InputOTP')[0]!.props['aria-invalid']).toBe(true);
  expect(control(tree, 'Text', 'recovery-code-error')[0]!.props.children).toBe(
    'Nhập đủ 6 chữ số trong email xác minh.',
  );
  await vi.waitFor(() => expect(focused).toEqual(['recovery-code']));
  expect(reset()).toHaveLength(0);
});

it('sends the code with the new password from the second screen and finishes', async () => {
  let tree = continueWith(await requestCode());
  tree = type(tree, 'PasswordInput', 'recovery-password', password);
  tree = type(tree, 'PasswordInput', 'recovery-confirmation', password);
  submit(tree);
  await vi.waitFor(() => expect(screen(render()).text).toContain('Đã đổi mật khẩu'));
  expect(reset()).toHaveLength(1);
  expect(JSON.parse(String(reset()[0]![1]?.body))).toEqual({ challengeId: 'opaque', code, password });
});

it('shows a mismatched confirmation on its field and sends nothing', async () => {
  let tree = continueWith(await requestCode());
  tree = type(tree, 'PasswordInput', 'recovery-password', password);
  tree = type(tree, 'PasswordInput', 'recovery-confirmation', 'Other123');
  submit(tree);
  tree = render();
  expect(control(tree, 'Text', 'recovery-confirmation-error')[0]!.props.children).toBe(
    'Mật khẩu xác nhận chưa khớp. Nhập lại đúng mật khẩu mới.',
  );
  expect(screen(tree).passwordInputs).toBe(2);
  await vi.waitFor(() => expect(focused).toEqual(['recovery-confirmation']));
  expect(reset()).toHaveLength(0);
});

it('returns to the first screen with the problem on the code field when the server refuses the code', async () => {
  fetcher.mockImplementation(async (input) =>
    String(input).endsWith('/forgot-password')
      ? new Response('{"challengeId":"opaque"}', { status: 202 })
      : new Response('{"code":"AUTHENTICATION_FAILED"}', { status: 401 }),
  );
  let tree = continueWith(await requestCode());
  tree = type(tree, 'PasswordInput', 'recovery-password', password);
  tree = type(tree, 'PasswordInput', 'recovery-confirmation', password);
  submit(tree);
  await vi.waitFor(() => expect(control((tree = render()), 'InputOTP')).toHaveLength(1));
  expect(reset()).toHaveLength(1);
  expect(screen(tree).passwordInputs).toBe(0);
  expect(screen(tree).text).toContain('Bước 1/2');
  expect(control(tree, 'InputOTP')[0]!.props['aria-invalid']).toBe(true);
  expect(control(tree, 'Text', 'recovery-code-error')[0]!.props.children).toBe(refusedCode);
  await vi.waitFor(() => expect(focused).toEqual(['recovery-code']));
  // Typing another code takes the refusal off; the password has to be typed again on the next screen.
  tree = type(tree, 'InputOTP', 'recovery-code', '654321');
  expect(control(tree, 'Text', 'recovery-code-error')).toHaveLength(0);
  tree = continueWith(tree, '654321');
  expect(screen(tree).passwordInputs).toBe(2);
  expect(control(tree, 'PasswordInput', 'recovery-password')[0]!.props.value).toBe('');
  // The empty password is not a problem before this screen's own press.
  expect(control(tree, 'Text', 'recovery-password-error')).toHaveLength(0);
});

it('stays on the password screen and says so when the request fails for another reason', async () => {
  fetcher.mockImplementation(async (input) =>
    String(input).endsWith('/forgot-password')
      ? new Response('{"challengeId":"opaque"}', { status: 202 })
      : new Response('{}', { status: 503 }),
  );
  let tree = continueWith(await requestCode());
  tree = type(tree, 'PasswordInput', 'recovery-password', password);
  tree = type(tree, 'PasswordInput', 'recovery-confirmation', password);
  submit(tree);
  await vi.waitFor(() => expect(control((tree = render()), 'ToastNotice')).toHaveLength(1));
  expect(screen(tree).passwordInputs).toBe(2);
  expect(screen(tree).codeBoxes).toBe(0);
  expect(control(tree, 'Button').find((node) => node.props.type === 'submit')!.props.disabled).toBe(false);
});

it('goes back from the password screen to an empty code screen', async () => {
  let tree = continueWith(await requestCode());
  tree = type(tree, 'PasswordInput', 'recovery-password', password);
  press(tree, 'Quay lại bước trước');
  tree = render();
  expect(screen(tree).codeBoxes).toBe(1);
  expect(screen(tree).passwordInputs).toBe(0);
  expect(screen(tree).text).toContain('Bước 1/2');
  expect(control(tree, 'InputOTP')[0]!.props.value).toBe('');
  expect(control(tree, 'Text', 'recovery-code-error')).toHaveLength(0);
  expect(reset()).toHaveLength(0);
});

it('asks the Console for the email alone: no account type to choose and none sent', async () => {
  entrance = 'CONSOLE';
  const first = render();
  expect(control(first, 'SelectField')).toHaveLength(0);
  expect(control(first, 'Input', 'recovery-email')).toHaveLength(1);
  expect(screen(first).text).toContain(
    'Nếu email có tài khoản StayFlow, chúng tôi sẽ gửi mã OTP. Mật khẩu mới áp dụng cho mọi vai trò của email này.',
  );
  await requestCode();
  expect(forgot()).toHaveLength(1);
  expect(JSON.parse(String(forgot()[0]![1]?.body))).toEqual({ email });
});

it('names itself only for the separate Admin recovery', async () => {
  await requestCode();
  expect(JSON.parse(String(forgot()[0]![1]?.body))).toEqual({ type: 'ADMIN', email });
  expect(screen(render()).text).not.toContain('mọi vai trò');
});
