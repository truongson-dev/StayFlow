import { beforeEach, expect, it, vi } from 'vitest';
import type { HttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], mutation: 0, pending: null as number | null }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useEffect: () => undefined,
  useMemo: (factory: () => unknown) => factory(),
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
  useQueryClient: () => ({}),
  useQuery: () => ({
    data: { endpoint: 'https://misa.test', enabled: false, taxCode: '0101', username: 'owner', hasSecret: true },
    isPending: false,
    isError: false,
  }),
  // requestSave, requestTest, confirm — in the order the form asks for them.
  useMutation: () => {
    const index = state.mutation++ % 3;
    return { mutate: vi.fn(), reset: vi.fn(), isPending: index === state.pending, error: null };
  },
}));
vi.mock('@di/ui', async () => ({
  ...(await vi.importActual<object>('@di/ui')),
  ...Object.fromEntries(
    [
      'LoadFailedState',
      'ToastNotice',
      'Button',
      'Checkbox',
      'DetailList',
      'FormField',
      'FormGrid',
      'FormPanel',
      'Label',
      'StatusPill',
      'Text',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
}));
vi.mock('@repo/features/configure-einvoice-provider', async (original) => ({
  ...(await original<object>()),
  createConfigureEinvoiceProviderFeature: () => ({ reset: vi.fn(), hasProof: () => true }),
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key }),
}));
vi.mock('@/shared/lib', () => ({
  requestError: () => ({ key: 'error' }),
  useActiveScope: (getScope: () => string | null) => getScope,
}));
vi.mock('@/shared/ui', () => ({ SectionSaveBar: 'SectionSaveBar', VerificationDialog: 'VerificationDialog' }));
vi.mock('./misa-template-panel', () => ({ MisaTemplatePanel: 'MisaTemplatePanel' }));
import { EinvoiceProviderPanel } from './einvoice-provider-panel';

type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
// The panel itself only places the connection form; the form is the component under test.
const form = nodes(
  EinvoiceProviderPanel({
    client: {} as HttpClient,
    sessionScope: 'owner',
    getScope: () => 'owner',
    accommodationId: 'hotel',
    canSave: true,
    canReadPolicy: false,
    policyRights: { create: false, update: false },
  }),
).find((node) => typeof node.type === 'function')!;
const render = () => {
  state.cursor = 0;
  state.mutation = 0;
  // The outcome belongs to the panel, whose state is not rendered here: its setter must not write the form's slots.
  return nodes(typeof form.type === 'function' ? form.type({ ...form.props, onOutcome: () => {} }) : null);
};

beforeEach(() => {
  state.hooks = [];
  state.pending = null;
});

it('says the MISA code is being verified only while it is confirmed, not while a code is sent', () => {
  (render().find((node) => node.props.label === 'Địa chỉ API')!.props.onChange as (value: string) => void)(
    'https://misa.example',
  );
  (render().find((node) => node.type === 'SectionSaveBar')!.props.onSave as () => void)();
  for (const [pending, confirming] of [
    [null, false],
    [0, false],
    [1, false],
    [2, true],
  ] as const) {
    state.pending = pending;
    const dialog = render().find((node) => node.type === 'VerificationDialog')!;
    expect(dialog.props).toMatchObject({ confirming, busy: pending !== null });
  }
});
