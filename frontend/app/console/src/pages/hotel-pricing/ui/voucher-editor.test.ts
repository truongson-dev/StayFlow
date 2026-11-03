import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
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
vi.mock('@di/ui', async () => {
  const actual = await vi.importActual<typeof import('@di/ui')>('@di/ui');
  return {
    ...Object.fromEntries(
      [
        'ToastNotice',
        'Button',
        'DateRangeField',
        'FieldGroup',
        'FormField',
        'FormGrid',
        'Text',
        'XStack',
        'YStack',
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
  StepperField: 'StepperField',
}));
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
    formatDate: String,
    voucherTypeLabels: { PERCENT: 'Phần trăm', FIXED: 'Số tiền' },
  };
});
import { Form, type FormFieldRegistry } from '@di/ui';
import { ApiRequestError } from '@repo/shared/api';
import { VoucherEditor } from './voucher-editor';

type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
const onSave = vi.fn();
const render = (failure?: unknown) => {
  state.cursor = 0;
  return nodes(
    VoucherEditor({ voucher: null, timeZone: 'Asia/Ho_Chi_Minh', busy: false, failure, onSave, onClose: vi.fn() }),
  );
};
const field = (tree: Node[], name: string) => tree.find((node) => node.props.name === name)!;
const type = (tree: Node[], name: string, value: string) => {
  (field(tree, name).props.onChange as (value: string) => void)(value);
  return render();
};
const root = (tree: Node[]) =>
  tree.find((node) => node.type === Form)!.props as {
    form: {
      error: (name: string) => string | undefined;
      submit: (onValid: () => void) => void;
      scope: FormFieldRegistry;
    };
    onSubmit: () => void;
  };
const fieldError = (tree: Node[], name: string) => root(tree).form.error(name);
/** Presses Save the way `Form.Submit` does. */
const save = (tree: Node[]) => {
  const button = tree.find((node) => node.type === Form.Submit)!;
  expect(button.props).toMatchObject({ component: 'Button', children: 'Lưu voucher' });
  expect(button.props.disabled).toBeUndefined();
  root(tree).form.submit(root(tree).onSubmit);
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  onSave.mockClear();
});

it('shows no error while typing, then inline errors on save with the first invalid field focused', async () => {
  let tree = type(render(), 'code', 'x');
  tree = type(tree, 'value', '120');
  expect(fieldError(tree, 'code')).toBeUndefined();
  expect(tree.some((node) => node.type === 'ToastNotice')).toBe(false);
  const focus = vi.fn();
  root(tree).form.scope.register('code', { focus });
  save(tree);
  expect(onSave).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(focus).toHaveBeenCalledOnce());
  tree = render();
  // The fields read the form's error themselves, inline.
  expect(field(tree, 'code').props.error).toBeUndefined();
  expect(fieldError(tree, 'code')).toContain('2–40 ký tự');
  expect(fieldError(tree, 'value')).toBe('Nhập phần trăm nguyên từ 1 đến 100.');
  tree = type(tree, 'code', 'HE2026');
  expect(fieldError(tree, 'code')).toBeUndefined();
  tree = type(tree, 'value', '10');
  save(tree);
  expect(onSave).toHaveBeenCalledWith('HE2026', expect.objectContaining({ type: 'PERCENT', value: 10 }));
});

it('puts a taken code on the code field instead of a toast', () => {
  const failure = new ApiRequestError({
    kind: 'http',
    status: 409,
    message: 'taken',
    code: 'PRICING_VOUCHER_CODE_TAKEN',
    params: { code: 'HE2026' },
  });
  const tree = render(failure);
  expect(fieldError(tree, 'code')).toBe('Mã voucher này đã được sử dụng.');
  expect(tree.some((node) => node.type === 'ToastNotice')).toBe(false);
});
