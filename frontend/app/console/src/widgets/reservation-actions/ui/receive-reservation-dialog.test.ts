import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  emptyPerson,
  manualPersonFields,
  MAX_OCCUPANTS,
  toCheckInPerson,
  type ManualPerson,
} from '@repo/features/check-in-stay';
const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[], mutate: vi.fn() }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
  useRef: (initial: unknown) => ({ current: initial }),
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
      'Button',
      'FieldGroup',
      'FormSection',
      'LoadFailedState',
      'Plus',
      'ChoicePicker',
      'Text',
      'ToastNotice',
      'Trash2',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
  // The tree is inspected, not rendered: Form keeps its props, Submit stays a named element.
  Form: Object.assign(() => null, { Submit: 'FormSubmit' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () =>
  Object.fromEntries(['ChoiceField', 'DesktopOverlay', 'DesktopOverlayClose'].map((name) => [name, name])),
);
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key, intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', async () => {
  // The root Vitest run has no `@/` alias: the actual helpers load by path, typed by the public index.
  const { requestError } = await vi.importActual<typeof import('@/shared/lib')>('../../../shared/lib');
  return { requestError, newIdempotencyKey: () => 'key' };
});
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: () => ({ mutate: state.mutate, reset: vi.fn(), isPending: false, isError: false, error: null }),
  useQuery: () => ({ isPending: false, isError: false, isSuccess: true, data: [], refetch: vi.fn() }),
}));
vi.mock('@/shared/ui', () => ({
  OccupantFields: 'OccupantFields',
}));
vi.mock('./reception-receipt', () => ({ ReceptionReceipt: 'ReceptionReceipt' }));
vi.mock('./stay-time-fields', () => ({ StayTimeFields: 'StayTimeFields' }));
import { ReceiveReservationDialog } from './receive-reservation-dialog';
type Node = {
  type: unknown;
  props: { children?: unknown; footer?: unknown; action?: unknown; [key: string]: unknown };
};
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
// The room is the one picked on the floor plan and the desk can not read the room list: the room needs no choice.
const render = () => {
  state.cursor = 0;
  return nodes(
    ReceiveReservationDialog({
      action: { kind: 'receive' },
      deps: {
        client: createHttpClient({ baseUrl: 'https://api.test' }),
        queryClient: new QueryClient(),
        sessionScope: 'staff',
        accommodationId: 'hotel',
      },
      timeZone: 'Asia/Ho_Chi_Minh',
      roomId: 'room-1',
      can: (permission) => permission !== 'property.room.read',
      onClose: vi.fn(),
    }),
  );
};
type OccupantForm = {
  error: (field: string) => string | undefined;
  errors: Record<string, string>;
  submit: (onValid: () => void) => void;
  scope: { register: (name: string, handle: { focus: () => void }) => () => void };
};
const blocks = (tree: Node[]) =>
  tree
    .filter((node) => node.type === 'OccupantFields')
    .map((node) => {
      const fields = node.props.fields as ReturnType<typeof manualPersonFields>;
      return {
        fields,
        entryKey: fields.fullName.name.slice(0, -9),
        title: node.props.title,
        action: node.props.action,
        disabled: node.props.disabled,
      };
    });
const change = (tree: Node[], index: number, person: ManualPerson) => {
  const updates: ((fields: ReturnType<typeof manualPersonFields>) => void)[] = [
    (f) => f.fullName.onChange(person.fullName),
    (f) => f.dateOfBirth.onChange(person.dateOfBirth),
    (f) => f.gender.onChange(person.gender),
    (f) => f.nationality.onChange(person.nationality),
    (f) => f.documentType.onChange(person.documentType),
    (f) => f.documentNumber.onChange(person.documentNumber),
    (f) => f.phone.onChange(person.phone),
    (f) => f.address.onChange(person.address),
    (f) => f.stayPurpose.onChange(person.stayPurpose),
    (f) => f.stayPurposeDetail?.onChange(person.stayPurposeDetail),
  ];
  for (const update of updates) {
    update(blocks(tree)[index]!.fields);
    tree = render();
  }
};
const addButton = (tree: Node[]) =>
  tree.find(
    (node) => node.type === 'Button' && nodes(node.props.children).length >= 0 && hasText(node, 'Thêm người ở khác'),
  );
const hasText = (node: Node, text: string) => [node.props.children].flat().includes(text);
// What pressing "Xác nhận nhận khách" does: the dialog's own form validates every block, then submits.
const press = (tree: Node[]) => {
  const root = tree[0]!;
  (root.props.form as OccupantForm).submit(root.props.onSubmit as () => void);
};
const form = (tree: Node[]) => tree[0]!.props.form as OccupantForm;
const adult: ManualPerson = {
  ...emptyPerson(),
  fullName: 'Nguyễn Văn An',
  dateOfBirth: '1990-01-02',
  gender: 'male',
  documentNumber: '001090000001',
  address: '12 Lê Lợi, Huế',
  stayPurpose: 'leisure',
};
const child: ManualPerson = { ...adult, fullName: 'Nguyễn Bảo An', dateOfBirth: '2020-03-04', documentNumber: '' };
beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  state.mutate.mockReset();
  vi.stubGlobal('React', React);
  // Ages are counted on this day, so the expected request does not change as the calendar moves on.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-29T05:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows the occupant as the primary guest right away, with no separate step to add them', () => {
  const tree = render();
  expect(blocks(tree)).toHaveLength(1);
  expect(blocks(tree)[0]).toMatchObject({ title: 'Người ở {0} · Khách đại diện', disabled: false });
  expect(tree.some((node) => hasText(node, 'Thêm người ở'))).toBe(false);
  // The only block can not be removed; another one can be added.
  expect(blocks(tree)[0]!.action).toBeFalsy();
  expect(addButton(tree)).toBeTruthy();
});

it('tells what is wrong with a filled block on its own field when confirming, and sends nothing', async () => {
  let tree = render();
  const key = blocks(tree)[0]!.entryKey;
  change(tree, 0, { ...adult, address: 'abc' });
  tree = render();
  // Nothing is locked: the action stays enabled and the problem waits for the press.
  expect(form(tree).error(`${key}.address`)).toBeUndefined();
  const focusAddress = vi.fn();
  form(tree).scope.register(`${key}.address`, { focus: focusAddress });
  press(tree);
  await vi.waitFor(() => expect(focusAddress).toHaveBeenCalledOnce());
  tree = render();
  expect(form(tree).errors).toEqual({ [`${key}.address`]: 'Địa chỉ từ 5 đến 300 ký tự.' });
  expect(state.mutate).not.toHaveBeenCalled();
});

it('flags a block that was never filled on every field it needs, not with a line about the list', async () => {
  let tree = render();
  const key = blocks(tree)[0]!.entryKey;
  press(tree);
  tree = render();
  const errors = form(tree).errors;
  expect(Object.keys(errors).sort()).toEqual(
    ['fullName', 'dateOfBirth', 'gender', 'documentNumber', 'address', 'stayPurpose'].map((f) => `${key}.${f}`).sort(),
  );
  expect(Object.values(errors)).not.toContain('Thêm ít nhất một người ở.');
  expect(Object.values(errors)).not.toContain('Thêm hoặc xóa thông tin người ở đang nhập trước khi nhận khách.');
  expect(form(tree).error('people')).toBeUndefined();
  expect(state.mutate).not.toHaveBeenCalled();
});

it('adds another empty block below, and any block can be removed until one is left', () => {
  const first = blocks(render())[0]!.entryKey;
  (addButton(render())!.props.onPress as () => void)();
  let tree = render();
  expect(blocks(tree).map((block) => block.title)).toEqual(['Người ở {0} · Khách đại diện', 'Người ở {0}']);
  expect(blocks(tree).every((block) => !!block.action)).toBe(true);
  const second = blocks(tree)[1]!.entryKey;
  expect(second).not.toBe(first);
  // Removing the primary guest makes the next block the primary one.
  const remove = nodes(blocks(tree)[0]!.action).find((node) => node.type === 'Button')!;
  expect(remove.props['aria-label']).toBe('Xóa người ở {0}');
  (remove.props.onPress as () => void)();
  tree = render();
  expect(blocks(tree).map((block) => [block.entryKey, block.title])).toEqual([
    [second, 'Người ở {0} · Khách đại diện'],
  ]);
  expect(blocks(tree)[0]!.action).toBeFalsy();
});

it('stops offering another block at the room limit and says so', () => {
  for (let n = 1; n < MAX_OCCUPANTS; n++) (addButton(render())!.props.onPress as () => void)();
  const tree = render();
  expect(blocks(tree)).toHaveLength(MAX_OCCUPANTS);
  expect(addButton(tree)).toBeUndefined();
  expect(tree.some((node) => hasText(node, 'Mỗi phòng nhận tối đa 20 người ở.'))).toBe(true);
});

it('sends every block as an occupant, the same request the guests added one by one made', () => {
  (addButton(render())!.props.onPress as () => void)();
  change(render(), 0, adult);
  change(render(), 1, child);
  const tree = render();
  expect(form(tree).errors).toEqual({});
  press(tree);
  expect(state.mutate).toHaveBeenCalledOnce();
  const sent = state.mutate.mock.calls[0]![0] as { people: unknown[]; roomId: string; idempotencyKey: string };
  expect(sent.people).toEqual(
    [
      { person: adult, age: 36, ageGroup: 'ADULT' as const },
      { person: child, age: 6, ageGroup: 'CHILD' as const },
    ].map((occupant) => toCheckInPerson({ key: 'k', kind: 'manual', ...occupant })),
  );
  expect(sent).toMatchObject({ roomId: 'room-1', idempotencyKey: 'key' });
});
