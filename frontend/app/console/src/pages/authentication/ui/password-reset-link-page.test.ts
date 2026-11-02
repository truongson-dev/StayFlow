import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
  useEffect: () => undefined,
  useRef: (current: unknown) => ({ current }),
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
    ['Button', 'Field', 'FormScope', 'KeyRound', 'PasswordInput', 'Text', 'ToastNotice', 'YStack'].map((name) => [
      name,
      name,
    ]),
  ),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('./authentication.module.css', () => ({ default: {} }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key }),
}));
vi.mock('@/shared/lib', async () => {
  // The root Vitest run has no `@/` alias: the actual helpers load by path, typed by the public index.
  const { serverFieldError, requestError } =
    await vi.importActual<typeof import('@/shared/lib')>('../../../shared/lib');
  return {
    serverFieldError,
    requestError,
  };
});
vi.mock('@/shared/platform', () => ({ takeEmailLinkToken: () => null, onEmailLinkChanged: () => () => undefined }));
vi.mock('@/shared/ui', () => ({ BrandMark: 'BrandMark', LanguageMenu: 'LanguageMenu' }));
import { PasswordResetLinkPage } from './password-reset-link-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const reset = vi.fn(async () => undefined);
const render = () => {
  state.cursor = 0;
  return nodes(PasswordResetLinkPage({ reset, onBack: vi.fn() }));
};
const field = (tree: Node[], name: string) => tree.find((node) => node.type === 'Field' && node.props.name === name)!;
/** The form model the fields read their inline error from. */
const fieldError = (tree: Node[], name: string) =>
  (tree.find((node) => node.type === 'FormScope')!.props.form as { error: (name: string) => string | undefined }).error(
    name,
  );
const type = (tree: Node[], name: string, value: string) => {
  const control = field(tree, name).props.children as (control: object) => Node;
  (control({ id: name, invalid: false, required: false }).props.onChangeText as (value: string) => void)(value);
  return render();
};
const submit = (tree: Node[]) => {
  expect(tree.find((node) => node.type === 'Button' && node.props.type === 'submit')!.props.disabled).toBe(false);
  (tree.find((node) => node.type === 'form')!.props.onSubmit as (event: object) => void)({ preventDefault() {} });
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  reset.mockClear();
  // The link token arrives through the email-link effect; seed it as the token state.
  render();
  state.hooks[0] = 'a'.repeat(43);
});

it('shows a mismatched confirmation inline only after Save, focuses it and sends nothing', async () => {
  let tree = type(render(), 'password', 'Owner123');
  tree = type(tree, 'confirmation', 'Other123');
  expect(fieldError(tree, 'confirmation')).toBeUndefined();
  expect(tree.find((node) => node.type === 'form')!.props.noValidate).toBe(true);
  const focus = vi.fn();
  (
    tree.find((node) => node.type === 'FormScope')!.props.form as {
      scope: { register: (name: string, handle: { focus: () => void }) => void };
    }
  ).scope.register('confirmation', { focus });
  submit(tree);
  await vi.waitFor(() => expect(focus).toHaveBeenCalledOnce());
  expect(reset).not.toHaveBeenCalled();
  tree = render();
  expect(fieldError(tree, 'confirmation')).toBe('Mật khẩu xác nhận chưa khớp. Nhập lại đúng mật khẩu mới.');
  // The field reads the form's error itself, inline.
  expect(field(tree, 'confirmation').props.error).toBeUndefined();
  tree = type(tree, 'confirmation', 'Owner123');
  expect(fieldError(tree, 'confirmation')).toBeUndefined();
  submit(tree);
  expect(reset).toHaveBeenCalledWith({ token: 'a'.repeat(43), password: 'Owner123' });
});
