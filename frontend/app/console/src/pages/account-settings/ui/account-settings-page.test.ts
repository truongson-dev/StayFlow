import { beforeEach, expect, it, vi } from 'vitest';
import type { HttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], mutate: vi.fn(), error: null as unknown }));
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
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: () => ({ mutate: state.mutate, isPending: false, isError: !!state.error, error: state.error }),
}));
vi.mock('@di/ui', async () => ({
  ...Object.fromEntries(
    [
      'ToastNotice',
      'Button',
      'Text',
      'YStack',
      'Field',
      'FormScope',
      'PasswordInput',
      'Tabs',
      'ShieldCheck',
      'KeyRound',
      'Clock',
      'HelpCircle',
    ].map((name) => [name, name]),
  ),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({ surfaceStyles: {} }));
vi.mock('./account-settings.module.css', () => ({ default: {} }));
vi.mock('@/widgets/my-access', () => ({ MyAccess: 'MyAccess' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key, intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', async () => {
  // The root Vitest run has no `@/` alias: the actual helpers load by path, typed by the public index.
  const { serverFieldError, requestError } =
    await vi.importActual<typeof import('@/shared/lib')>('../../../shared/lib');
  return {
    serverFieldError,
    requestError,
    formatDateTime: String,
    initialsOf: () => 'A',
  };
});
import { ApiRequestError } from '@repo/shared/api';
import { AccountSettingsPage } from './account-settings-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
/** The tab the host keeps in the URL; the page only asks to change it. */
const host = { tab: 'security' as 'security' | 'access' };
const render = (access?: { sessionScope: string; accommodationId: string; owner: boolean }) => {
  state.cursor = 0;
  return nodes(
    AccountSettingsPage({
      client: {} as HttpClient,
      onChanged: vi.fn(),
      timeZone: 'Asia/Ho_Chi_Minh',
      access,
      tab: host.tab,
      onTabChange: (tab) => {
        host.tab = tab;
      },
    }),
  );
};
const field = (tree: Node[], name: string) => tree.find((node) => node.type === 'Field' && node.props.name === name)!;
/** The form model the fields read their inline error from. */
const fieldError = (tree: Node[], name: string) =>
  (tree.find((node) => node.type === 'FormScope')!.props.form as { error: (name: string) => string | undefined }).error(
    name,
  );
const type = (tree: Node[], name: string, value: string, access?: Parameters<typeof render>[0]) => {
  const control = field(tree, name).props.children as (control: object) => Node;
  const input = nodes(control({ id: name, invalid: false, required: true })).find(
    (node) => node.type === 'PasswordInput',
  )!;
  (input.props.onChangeText as (value: string) => void)(value);
  return render(access);
};
const submit = (tree: Node[]) => {
  expect(tree.find((node) => node.type === 'Button' && node.props.type === 'submit')!.props.disabled).toBe(false);
  (tree.find((node) => node.type === 'form')!.props.onSubmit as (event: object) => void)({ preventDefault() {} });
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.mutate.mockClear();
  state.error = null;
  host.tab = 'security';
});

it('reports a mismatched confirmation inline on submit, focusing it, without a request', async () => {
  let tree = type(render(), 'currentPassword', 'old-pass1');
  tree = type(tree, 'newPassword', 'Owner123');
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
  expect(state.mutate).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(focus).toHaveBeenCalledOnce());
  tree = render();
  expect(fieldError(tree, 'confirmation')).toBe('Mật khẩu xác nhận chưa khớp. Nhập lại đúng mật khẩu mới.');
  // The field reads the form's error itself, inline.
  expect(field(tree, 'confirmation').props.error).toBeUndefined();
  expect(fieldError(tree, 'newPassword')).toBeUndefined();
  tree = type(tree, 'confirmation', 'Owner123');
  expect(fieldError(tree, 'confirmation')).toBeUndefined();
  submit(tree);
  expect(state.mutate).toHaveBeenCalledWith(
    { currentPassword: 'old-pass1', newPassword: 'Owner123' },
    expect.anything(),
  );
});

it('keeps a wrong current password a form-level toast', () => {
  state.error = new ApiRequestError({ kind: 'http', status: 401, message: 'x' });
  const tree = render();
  expect(tree.some((node) => node.type === 'ToastNotice')).toBe(true);
  expect(fieldError(tree, 'currentPassword')).toBeUndefined();
});

const hotel = { sessionScope: 'scope', accommodationId: 'hotel-1', owner: true };
const tabs = (tree: Node[]) => tree.find((node) => node.type === 'Tabs');

it('shows no tabs and no access to an account that works in no hotel, whatever tab is asked for', () => {
  host.tab = 'access';
  const tree = render();
  expect(tabs(tree)).toBeUndefined();
  expect(tree.some((node) => node.type === 'MyAccess')).toBe(false);
  expect(tree.some((node) => node.type === 'form')).toBe(true);
});

it('opens a hotel account on Bảo mật and lists its access only on the Quyền truy cập tab', () => {
  let tree = render(hotel);
  expect(tabs(tree)!.props).toMatchObject({ value: 'security' });
  expect((tabs(tree)!.props.items as { value: string; label: string }[]).map((item) => item.label)).toEqual([
    'Bảo mật',
    'Quyền truy cập',
  ]);
  expect(tree.some((node) => node.type === 'form')).toBe(true);
  expect(tree.some((node) => node.type === 'MyAccess')).toBe(false);

  (tabs(tree)!.props.onChange as (value: string) => void)('access');
  expect(host.tab).toBe('access');
  tree = render(hotel);
  expect(tabs(tree)!.props).toMatchObject({ value: 'access' });
  expect(tree.find((node) => node.type === 'MyAccess')!.props).toMatchObject({
    sessionScope: 'scope',
    accommodationId: 'hotel-1',
    owner: true,
  });
  expect(tree.some((node) => node.type === 'form')).toBe(false);
});

it('keeps what was typed in the password form while the other tab is open', () => {
  type(render(hotel), 'newPassword', 'Owner123', hotel);
  host.tab = 'access';
  render(hotel);
  host.tab = 'security';
  const tree = render(hotel);
  const control = field(tree, 'newPassword').props.children as (control: object) => Node;
  const input = nodes(control({ id: 'newPassword', invalid: false, required: true })).find(
    (node) => node.type === 'PasswordInput',
  )!;
  expect(input.props.value).toBe('Owner123');
});
