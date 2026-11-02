import { beforeEach, expect, it, vi } from 'vitest';
import type { HttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  mutation: 0,
  mutate: vi.fn(),
  createError: null as unknown,
  pending: null as number | null,
  noticeExistingLogin: vi.fn(),
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
  useEffect: () => undefined,
  useMemo: (factory: () => unknown) => factory(),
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
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({}),
  useQuery: () => ({ data: [], isPending: false, isError: false, refetch: vi.fn() }),
  // create, challenge, confirm, update — in the order the editor asks for them.
  useMutation: () => {
    const index = state.mutation++ % 4;
    return {
      mutate: state.mutate,
      reset: vi.fn(),
      isPending: index === state.pending,
      error: index === 0 ? state.createError : null,
    };
  },
}));
vi.mock('@di/ui', async () => {
  const actual = await vi.importActual<typeof import('@di/ui')>('@di/ui');
  return {
    ...Object.fromEntries(
      [
        'LoadFailedState',
        'ToastNotice',
        'Button',
        'Field',
        'Text',
        'FormField',
        'PasswordInput',
        'InputOTP',
        'FieldGroup',
        'VerifyCodeButton',
      ].map((name) => [name, name]),
    ),
    Form: actual.Form,
    useForm: actual.useForm,
  };
});
vi.mock('@di/ui/desktop.web', () => ({
  DesktopOverlayClose: 'DesktopOverlayClose',
  useDraftChanges: () => false,
  ChoiceField: 'ChoiceField',
  DesktopOverlay: 'DesktopOverlay',
}));
vi.mock('@repo/entities/access', () => ({
  creatableStaffRoles: () => [{ code: 'housekeeper', name: 'Buồng phòng' }],
  myAccessQueryOptions: () => ({}),
  roleTemplatesQueryOptions: () => ({}),
  staffRoleLabel: () => null,
}));
vi.mock('@repo/features/create-staff', async (original) => ({
  ...(await original<object>()),
  createCreateStaffFeature: () => ({
    reset: vi.fn(),
    createMutationOptions: {},
    requestChallenge: vi.fn(),
    confirmMutationOptions: {},
    hasProof: () => true,
  }),
}));
vi.mock('@repo/features/update-staff-profile', async (original) => ({
  ...(await original<object>()),
  updateStaffProfileMutationOptions: () => ({}),
}));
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
    useActiveScope: (getScope: () => string | null) => getScope,
  };
});
vi.mock('@/shared/ui', () => ({ useExistingLoginNotice: () => state.noticeExistingLogin }));
import { Form } from '@di/ui';
import { ApiRequestError } from '@repo/shared/api';
import { StaffEditor } from './staff-editor';

type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
const render = (onClose = vi.fn()) => {
  state.cursor = 0;
  state.mutation = 0;
  return nodes(
    StaffEditor({
      client: {} as HttpClient,
      sessionScope: 'owner',
      accommodationId: 'hotel',
      getScope: () => 'owner',
      staff: null,
      onClose,
    }),
  );
};
type FormModel = {
  error: (name: string) => string | undefined;
  submit: (onValid: () => void) => void;
  scope: { register: (name: string, handle: { focus: () => void }) => void };
};
const field = (tree: Node[], name: string) => tree.find((node) => node.props.name === name)!;
const root = (tree: Node[]) =>
  tree.find((node) => node.type === Form)!.props as { form: FormModel; onSubmit: () => void };
const fieldError = (tree: Node[], name: string) => root(tree).form.error(name);
const submit = (tree: Node[]) => tree.find((node) => node.type === 'VerifyCodeButton')!;
const press = (tree: Node[]) => (submit(tree).props.onPress as () => void)();

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.mutate.mockClear();
  state.noticeExistingLogin.mockClear();
  state.createError = null;
  state.pending = null;
});

it('identifies create-member fields for browser autofill without changing the password visibility control', () => {
  const tree = render();
  expect(field(tree, 'name').props).toMatchObject({
    inputName: 'name',
    type: 'text',
    autoComplete: 'name',
  });
  expect(field(tree, 'email').props).toMatchObject({
    inputName: 'email',
    type: 'email',
    autoComplete: 'email',
  });
  expect(field(tree, 'phone').props).toMatchObject({
    inputName: 'phone',
    type: 'tel',
    autoComplete: 'tel',
  });

  const password = field(tree, 'password');
  const renderPassword = password.props.children as (control: {
    id: string;
    describedBy?: string;
    invalid: boolean;
    required: boolean;
  }) => Node;
  const passwordInput = nodes(renderPassword({ id: 'password-field', invalid: false, required: true }))[0]!;
  expect(passwordInput.props).toMatchObject({
    id: 'password-field',
    name: 'password',
    autoComplete: 'new-password',
  });
});

it('preserves phone formatting characters and rejects letters when the field changes', () => {
  (field(render(), 'phone').props.onChange as (value: string) => void)('abdsda');
  expect(field(render(), 'phone').props.value).toBe('');

  (field(render(), 'phone').props.onChange as (value: string) => void)('+84 (9a0) 12.34-56');
  expect(field(render(), 'phone').props.value).toBe('+84 (90) 12.34-56');
});

it('says the code is being verified only while the manager code is confirmed', () => {
  // create, challenge, confirm, update: only the confirmation checks a code.
  for (const [pending, verifying] of [
    [0, false],
    [1, false],
    [2, true],
    [3, false],
  ] as const) {
    state.pending = pending;
    const action = render().find((node) => node.type === 'VerifyCodeButton')!;
    expect(action.props).toMatchObject({ verifying, disabled: true });
  }
});

it('keeps Create enabled and shows every inline problem on click without a request', async () => {
  let tree = render();
  expect(fieldError(tree, 'name')).toBeUndefined();
  const button = submit(tree);
  expect(button.props).toMatchObject({ verifying: false, disabled: false, children: 'Tạo tài khoản' });
  // Fields show the form's error themselves (no explicit error prop).
  expect(field(tree, 'name').props.error).toBeUndefined();
  const focus = vi.fn();
  root(tree).form.scope.register('name', { focus });
  press(tree);
  expect(state.mutate).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(focus).toHaveBeenCalledOnce());
  tree = render();
  expect(fieldError(tree, 'name')).toBe('Nhập họ và tên thành viên.');
  expect(fieldError(tree, 'email')).toBe('Nhập email đăng nhập của thành viên.');
  expect(fieldError(tree, 'password')).toBe('Mật khẩu cần 6–128 ký tự, có cả chữ và số.');
  expect(fieldError(tree, 'roleCode')).toBe('Chọn vai trò cho thành viên.');
});

const malformedEmail = 'Email đăng nhập chưa đúng định dạng, ví dụ ten@congty.vn.';

it('shows a malformed sign-in email on its field when Create is pressed, without a request', async () => {
  (field(render(), 'name').props.onChange as (value: string) => void)('An');
  (field(render(), 'email').props.onChange as (value: string) => void)('an@example.123');
  let tree = render();
  const focus = vi.fn();
  root(tree).form.scope.register('email', { focus });
  press(tree);
  expect(state.mutate).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(focus).toHaveBeenCalledOnce());
  tree = render();
  expect(fieldError(tree, 'email')).toBe(malformedEmail);
  expect(fieldError(tree, 'name')).toBeUndefined();
});

it('shows a sign-in email the backend refused on the email field until the email is edited', () => {
  state.createError = new ApiRequestError({
    kind: 'http',
    status: 400,
    message: 'x',
    code: 'STAFF_EMAIL_INVALID',
    params: { field: 'email' },
  });
  let tree = render();
  expect(fieldError(tree, 'email')).toBe(malformedEmail);
  expect(tree.some((node) => node.type === 'ToastNotice')).toBe(false);
  (field(tree, 'email').props.onChange as (value: string) => void)('other@example.com');
  state.createError = null; // edit() resets the mutation
  tree = render();
  expect(fieldError(tree, 'email')).toBeUndefined();
});

it('shows a taken email on the email field until the email is edited', () => {
  state.createError = new ApiRequestError({ kind: 'http', status: 409, message: 'x', code: 'STAFF_EMAIL_EXISTS' });
  let tree = render();
  expect(fieldError(tree, 'email')).toBe('Email này đã được dùng cho nhân viên khác.');
  expect(tree.some((node) => node.type === 'ToastNotice')).toBe(false);
  (field(tree, 'email').props.onChange as (value: string) => void)('other@example.com');
  state.createError = null; // edit() resets the mutation
  tree = render();
  expect(fieldError(tree, 'email')).toBeUndefined();
});

it('tells the creator when the new member joined an email that already signs in, then closes', async () => {
  const onClose = vi.fn();
  const change = (name: string, value: string) => {
    const tree = render(onClose);
    const handler = field(tree, name).props;
    if (name === 'password') {
      const render = handler.children as (state: object) => Node;
      return (nodes(render({}))[0]!.props.onChangeText as (value: string) => void)(value);
    }
    return ((handler.onChange ?? handler.onValueChange) as (value: string) => void)(value);
  };
  change('name', 'Team');
  change('email', 'known@example.test');
  change('password', 'typed-password-1');
  change('roleCode', 'housekeeper');
  press(render(onClose));
  await vi.waitFor(() => expect(state.mutate).toHaveBeenCalledOnce());
  const { onSuccess } = state.mutate.mock.calls[0]![1] as { onSuccess: (created: object) => void };
  onSuccess({ id: 'staff', usesExistingLogin: true });
  expect(state.noticeExistingLogin).toHaveBeenCalledExactlyOnceWith({ id: 'staff', usesExistingLogin: true });
  expect(onClose).toHaveBeenCalledOnce();
});
