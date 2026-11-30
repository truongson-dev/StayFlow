import { beforeEach, expect, it, vi } from 'vitest';
import type { Accommodation } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  held: undefined as (() => void) | undefined,
  dismiss: vi.fn(),
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useEffect: () => undefined,
  useMemo: (factory: () => unknown) => factory(),
  useRef: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = { current: initial };
    return state.hooks[index];
  },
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
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));
vi.mock('@di/ui', async () => ({
  ...(await vi.importActual<object>('@di/ui')),
  ...Object.fromEntries(
    ['Button', 'InputOTP', 'Label', 'Text', 'ToastNotice', 'VerifyCodeButton', 'YStack'].map((name) => [name, name]),
  ),
}));
vi.mock('@di/ui/desktop.web', () => ({ DesktopOverlay: 'DesktopOverlay' }));
// Every server call is held until the test releases it, so the dialog can be read while it waits.
const held = () =>
  new Promise<void>((done) => {
    state.held = done;
  });
vi.mock('@repo/features/change-accommodation-availability', async (original) => ({
  ...(await original<object>()),
  createChangeAccommodationAvailability: () => ({
    reset: vi.fn(),
    resume: held,
    requestSuspend: held,
    suspend: held,
    hasProof: () => true,
  }),
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key }),
}));
vi.mock('@/shared/lib', () => ({
  requestError: () => ({ key: 'error' }),
  useOtpResend: () => ({
    remaining: 0,
    message: null,
    start: vi.fn(),
    syncFailure: vi.fn(),
    hold: () => false,
    dismiss: state.dismiss,
  }),
}));
import { AccommodationAvailabilityDialog } from './accommodation-availability-dialog';

type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
const render = (status: Accommodation['status']) => {
  state.cursor = 0;
  return nodes(
    AccommodationAvailabilityDialog({
      hotel: { id: 'hotel', name: 'Sông Hàn', status } as Accommodation,
      client: {} as HttpClient,
      sessionScope: 'owner',
      getScope: () => 'owner',
      onClose: vi.fn(),
    }),
  );
};
const action = (tree: Node[]) => tree.find((node) => node.type === 'VerifyCodeButton')!;
const resendCode = (tree: Node[]) =>
  tree.find((node) => node.type === 'Button' && node.props.children === 'Gửi lại mã')!;
const press = (node: Node) => (node.props.onPress as () => void)();
async function release() {
  state.held?.();
  await vi.waitFor(() => expect(action(render('active')).props.verifying).toBe(false));
}

beforeEach(() => {
  state.hooks = [];
  state.held = undefined;
  state.dismiss.mockClear();
});

it('says the code is being verified only while the suspension code is checked, not while a code is sent', async () => {
  press(action(render('active')));
  expect(action(render('active')).props).toMatchObject({ verifying: false, disabled: true });
  await release();
  await vi.waitFor(() => expect(resendCode(render('active'))).toBeDefined());

  press(resendCode(render('active')));
  expect(action(render('active')).props).toMatchObject({ verifying: false, disabled: true });
  await release();

  (render('active').find((node) => node.type === 'InputOTP')!.props.onChangeText as (code: string) => void)('004219');
  expect(state.dismiss).not.toHaveBeenCalled();
  press(action(render('active')));
  expect(action(render('active')).props).toMatchObject({ verifying: true, disabled: true });
  // An earlier "Gửi lại sau N giây" message leaves the screen while the code is checked.
  expect(state.dismiss).toHaveBeenCalledOnce();
  await release();
});

it('does not say a code is verified while a suspended hotel is resumed', () => {
  press(action(render('suspended')));
  expect(action(render('suspended')).props).toMatchObject({ verifying: false, disabled: true });
});
