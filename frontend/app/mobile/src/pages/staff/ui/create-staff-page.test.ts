import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { MyAccess } from '@repo/entities/access';
import type { QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  mutation: 0,
  pending: null as number | null,
  mutate: vi.fn(),
  toast: { show: vi.fn() },
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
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
  useQuery: () => ({ data: [], isPending: false, isError: false }),
  // create, challenge, confirm — in the order the page asks for them.
  useMutation: () => {
    const index = state.mutation++ % 3;
    return {
      mutate: index === 0 ? state.mutate : vi.fn(),
      reset: vi.fn(),
      isPending: index === state.pending,
      error: null,
    };
  },
}));
vi.mock('@repo/entities/access', async (original) => ({
  ...(await original<object>()),
  creatableStaffRoles: () => [{ code: 'housekeeper', name: 'Buồng phòng', permissionCodes: ['a', 'b'] }],
}));
vi.mock('@di/ui', async () => ({
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
  useAppToast: () => state.toast,
  ...Object.fromEntries(
    [
      'ToastNotice',
      'Button',
      'FormField',
      'Field',
      'SelectField',
      'InputOTP',
      'PasswordInput',
      'LoadFailedState',
      'LoadingSkeleton',
      'Stack',
      'Text',
      'VerifyCodeButton',
      'FieldGroup',
      'FormScope',
    ].map((name) => [name, name]),
  ),
}));
vi.mock('../../../shared/lib', () => ({
  useMobileText: () => ({
    t: (key: string) => key,
    message: (value: { key: string }) => value.key,
    errorText: () => '',
  }),
}));
import { createCreateStaffFeature, type CreateStaffDependencies } from '@repo/features/create-staff';
import { CreateStaffPage } from './create-staff-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const dependencies: CreateStaffDependencies = {
  client: {} as HttpClient,
  queryClient: {} as QueryClient,
  sessionScope: 'owner',
  accommodationId: 'hotel',
  getSessionScope: () => 'owner',
};
const feature = createCreateStaffFeature(dependencies);
const render = (onCreated = vi.fn()) => {
  state.cursor = 0;
  state.mutation = 0;
  return nodes(
    CreateStaffPage({
      dependencies,
      feature,
      access: {} as MyAccess,
      onCreated,
    }),
  );
};

beforeEach(() => {
  state.hooks = [];
  state.pending = null;
  state.mutate.mockClear();
  state.toast.show.mockClear();
});

it('says the manager code is being verified only while it is confirmed', () => {
  render();
  // name, email, phone, password, role, code, then the code step itself.
  state.hooks[6] = true;
  for (const [pending, verifying] of [
    [null, false],
    [0, false],
    [1, false],
    [2, true],
  ] as const) {
    state.pending = pending;
    const action = render().find((node) => node.type === 'VerifyCodeButton')!;
    expect(action.props).toMatchObject({ verifying, disabled: true });
  }
});

it.each([
  [true, 1],
  [false, 0],
  [undefined, 0],
])(
  'tells the creator an existing login was reused only when the server says so (%s)',
  async (usesExistingLogin, shown) => {
    // name, email, phone, password, role: a valid ordinary member.
    state.hooks = ['Team', 'known@example.test', '', 'typed-password-1', 'housekeeper'];
    const onCreated = vi.fn();
    const create = render(onCreated).find((node) => node.type === 'Button' && node.props.children === 'Tạo nhân viên')!;
    (create.props.onPress as () => void)();
    await vi.waitFor(() => expect(state.mutate).toHaveBeenCalledOnce());
    const staff = { id: 'staff', usesExistingLogin };
    (state.mutate.mock.calls[0]![1] as { onSuccess: (created: object) => void }).onSuccess(staff);
    expect(state.toast.show).toHaveBeenCalledTimes(shown);
    if (shown)
      expect(state.toast.show).toHaveBeenCalledWith({
        id: 'existing-login',
        tone: 'info',
        message: 'Email này đã có tài khoản StayFlow. Người dùng đăng nhập bằng mật khẩu hiện có.',
      });
    expect(onCreated).toHaveBeenCalledExactlyOnceWith(staff);
  },
);

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
