import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import {
  emptyPerson,
  manualPersonFields,
  MAX_OCCUPANTS,
  toCheckInPerson,
  type ManualPerson,
} from '@repo/features/check-in-stay';
const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  mutate: vi.fn(),
  booker: { guestId: 'g-1', fullName: 'Khách', phone: '0901111122' } as {
    guestId: string;
    fullName: string | null;
    phone?: string;
  },
  booking: {} as Record<string, unknown>,
  rooms: [] as unknown[],
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
  useEffect: () => undefined,
  useMemo: (compute: () => unknown) => compute(),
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
      'GroupPaymentPicker',
      'Plus',
      'ChoicePicker',
      'Text',
      'LoadFailedState',
      'ToastNotice',
      'Trash2',
      'WizardPanel',
      'WizardSteps',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
  // The tree is inspected, not rendered: Form keeps its props, Submit stays a named element.
  Form: Object.assign(() => null, { Submit: 'FormSubmit', Back: 'FormBack' }),
  useForm: (await vi.importActual<typeof import('@di/ui')>('@di/ui')).useForm,
}));
vi.mock('@di/ui/desktop.web', () => ({ DesktopOverlay: 'DesktopOverlay' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key, intl: 'vi-VN' }),
}));
vi.mock('@/shared/lib', async () => {
  // The root Vitest run has no `@/` alias: the actual helpers load by path, typed by the public index.
  const { requestError } = await vi.importActual<typeof import('@/shared/lib')>('../../../shared/lib');
  return { requestError };
});
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useMutation: () => ({ mutate: state.mutate, reset: vi.fn(), isPending: false, isError: false, error: null }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    isPending: false,
    isError: false,
    isSuccess: true,
    refetch: vi.fn(),
    data:
      queryKey[0] === 'booking' && queryKey.includes('detail')
        ? {
            id: 'b-1',
            code: 'BK26-0001',
            status: 'CONFIRMED',
            booker: state.booker,
            folio: null,
            ...state.booking,
            rooms: [
              { id: 'br-1', status: 'PENDING', roomId: 'r-1', roomCode: '101', roomTypeId: 't-1', occupants: [] },
              ...state.rooms,
            ],
          }
        : undefined,
  }),
}));
vi.mock('@/shared/ui', () => ({ OccupantFields: 'OccupantFields' }));
vi.mock('./check-in-money-step', () => ({ CheckInMoneyStep: 'CheckInMoneyStep' }));
vi.mock('./check-in-room-step', () => ({ CheckInRoomStep: 'CheckInRoomStep' }));
vi.mock('./check-in-step-parts', () => ({ CheckInRecap: 'CheckInRecap', CheckInStepHeading: 'CheckInStepHeading' }));
vi.mock('./check-in-success', () => ({ CheckInSuccess: 'CheckInSuccess' }));
vi.mock('./check-in-summary', () => ({ CheckInSummary: 'CheckInSummary' }));
import { CheckInPeopleStep } from './check-in-people-step';
import { ManualCheckIn } from './manual-check-in';
type Node = {
  type: unknown;
  props: { children?: unknown; footer?: unknown; action?: unknown; [key: string]: unknown };
};
const nodes = (value: unknown): Node[] => {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  // The people step holds the fields under test: it is read as part of the tree.
  if (node.type === CheckInPeopleStep)
    return nodes(CheckInPeopleStep(node.props as unknown as Parameters<typeof CheckInPeopleStep>[0]));
  return [node, ...nodes(node.props.children), ...nodes(node.props.footer)];
};
const render = (managedStays = true) => {
  state.cursor = 0;
  return nodes(
    ManualCheckIn({
      dependencies: {
        client: createHttpClient({ baseUrl: 'https://api.test' }),
        sessionScope: 'staff',
        accommodationId: 'hotel',
      } as Parameters<typeof ManualCheckIn>[0]['dependencies'],
      timeZone: 'Asia/Ho_Chi_Minh',
      bookingId: 'b-1',
      managedStays,
      can: () => true,
      onPending: vi.fn(),
      onDirty: vi.fn(),
      onClose: vi.fn(),
    }),
  );
};
type DrawerForm = {
  error: (field: string) => string | undefined;
  errors: Record<string, string>;
  submit: (onValid: () => void) => void;
  scope: { register: (name: string, handle: { focus: () => void }) => void };
};
const drawer = (tree: Node[]) => tree.find((node) => 'onSubmit' in node.props)!.props;
const form = (tree: Node[]) => drawer(tree).form as DrawerForm;
// What pressing "Giao phòng" does: the dialog's own form validates every block, then submits.
const confirm = (tree: Node[]) => form(tree).submit(drawer(tree).onSubmit as () => void);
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
// Hooks of the component, in order: which booked room, ready room, result, now, surcharge choice, then the open step.
const OPENED_STEP = 5;
const hasText = (node: Node, text: string) => [node.props.children].flat().includes(text);
const button = (tree: Node[], text: string) => tree.find((node) => node.type === 'Button' && hasText(node, text));
const press = (node: Node | undefined) => (node!.props.onPress as () => void)();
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
  // These tests work on the people of the booking's only room.
  state.hooks = [];
  state.hooks[OPENED_STEP] = 'people';
  state.booker = { guestId: 'g-1', fullName: 'Khách', phone: '0901111122' };
  state.booking = {};
  state.rooms = [];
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
  expect(button(tree, 'Thêm người ở')).toBeUndefined();
  expect(button(tree, 'Thêm người ở khác')).toBeTruthy();
  // The only block can be neither removed nor made the representative.
  expect(blocks(tree)[0]!.action).toBeFalsy();
});

it('tells what is wrong with a filled block on its own field when confirming, and sends nothing', async () => {
  let tree = render();
  const key = blocks(tree)[0]!.entryKey;
  change(tree, 0, { ...adult, address: 'abc' });
  tree = render();
  // Nothing is locked: the action stays enabled and the problem waits for the press.
  const submit = tree.find((node) => node.type === 'FormSubmit')!;
  expect(submit.props.blocked).toBe(false);
  expect(form(tree).error(`${key}.address`)).toBeUndefined();
  const focusAddress = vi.fn();
  form(tree).scope.register(`${key}.address`, { focus: focusAddress });
  confirm(tree);
  await vi.waitFor(() => expect(focusAddress).toHaveBeenCalledOnce());
  tree = render();
  expect(form(tree).errors).toEqual({ [`${key}.address`]: 'Địa chỉ từ 5 đến 300 ký tự.' });
  expect(state.mutate).not.toHaveBeenCalled();
});

it('flags a block that was never filled on every field it needs, not with a line about the list', () => {
  let tree = render();
  const key = blocks(tree)[0]!.entryKey;
  confirm(tree);
  tree = render();
  // The booker's name opens in the primary block, so the rest of what the document holds is what is missing.
  expect(Object.keys(form(tree).errors).sort()).toEqual(
    ['dateOfBirth', 'gender', 'documentNumber', 'address', 'stayPurpose'].map((f) => `${key}.${f}`).sort(),
  );
  const said = Object.values(form(tree).errors);
  expect(said).not.toContain('Thêm ít nhất một người ở.');
  expect(said).not.toContain('Thêm hoặc xóa thông tin người ở đang nhập trước khi nhận khách.');
  expect(form(tree).error('people')).toBeUndefined();
  expect(state.mutate).not.toHaveBeenCalled();
});

it('moves to the first problem in the order the fields are laid out in this dialog', async () => {
  let tree = render();
  const key = blocks(tree)[0]!.entryKey;
  // Both screens follow the shared block: birth date precedes the reason for staying.
  change(tree, 0, { ...adult, dateOfBirth: '', stayPurpose: '' });
  tree = render();
  const focus = { stayPurpose: vi.fn(), dateOfBirth: vi.fn() };
  form(tree).scope.register(`${key}.stayPurpose`, { focus: focus.stayPurpose });
  form(tree).scope.register(`${key}.dateOfBirth`, { focus: focus.dateOfBirth });
  confirm(tree);
  await vi.waitFor(() => expect(focus.dateOfBirth).toHaveBeenCalledOnce());
  expect(focus.stayPurpose).not.toHaveBeenCalled();
});

it('adds another empty block below, which any block can leave until one is left', () => {
  const first = blocks(render())[0]!.entryKey;
  press(button(render(), 'Thêm người ở khác'));
  let tree = render();
  expect(blocks(tree).map((block) => block.title)).toEqual(['Người ở {0} · Khách đại diện', 'Người ở {0}']);
  const second = blocks(tree)[1]!.entryKey;
  expect(second).not.toBe(first);
  // Only the later block can be made the representative; both can be removed.
  expect(nodes(blocks(tree)[0]!.action).some((node) => hasText(node, 'Làm đại diện'))).toBe(false);
  expect(nodes(blocks(tree)[1]!.action).some((node) => hasText(node, 'Làm đại diện'))).toBe(true);
  const removeFirst = nodes(blocks(tree)[0]!.action).find((node) => node.props['aria-label'] === 'Xóa người ở {0}');
  press(removeFirst);
  tree = render();
  expect(blocks(tree).map((block) => [block.entryKey, block.title])).toEqual([
    [second, 'Người ở {0} · Khách đại diện'],
  ]);
  expect(blocks(tree)[0]!.action).toBeFalsy();
});

it('flags an extra block that was left empty on its own fields', () => {
  let tree = render();
  const first = blocks(tree)[0]!.entryKey;
  change(tree, 0, adult);
  press(button(render(), 'Thêm người ở khác'));
  tree = render();
  const second = blocks(tree)[1]!.entryKey;
  confirm(tree);
  tree = render();
  const keys = Object.keys(form(tree).errors);
  expect(keys.length).toBeGreaterThan(0);
  expect(keys.every((key) => key.startsWith(`${second}.`))).toBe(true);
  expect(keys.some((key) => key.startsWith(`${first}.`))).toBe(false);
  expect(state.mutate).not.toHaveBeenCalled();
});

it('makes a later block the representative with what was typed in it', () => {
  press(button(render(), 'Thêm người ở khác'));
  change(render(), 1, child);
  const tree = render();
  const [first, second] = blocks(tree).map((block) => block.entryKey);
  press(nodes(blocks(tree)[1]!.action).find((node) => hasText(node, 'Làm đại diện')));
  expect(blocks(render()).map((block) => [block.entryKey, block.fields.fullName.value])).toEqual([
    [second, child.fullName],
    [first, 'Khách'],
  ]);
});

it('stops offering another block at the room limit and says so', () => {
  for (let n = 1; n < MAX_OCCUPANTS; n++) press(button(render(), 'Thêm người ở khác'));
  const tree = render();
  expect(blocks(tree)).toHaveLength(MAX_OCCUPANTS);
  expect(button(tree, 'Thêm người ở khác')).toBeUndefined();
  expect(tree.some((node) => hasText(node, 'Mỗi phòng nhận tối đa 20 người ở.'))).toBe(true);
});

it('sends every block as an occupant, the same request the guests added one by one made', () => {
  press(button(render(), 'Thêm người ở khác'));
  change(render(), 0, adult);
  change(render(), 1, child);
  const tree = render();
  expect(form(tree).errors).toEqual({});
  confirm(tree);
  expect(state.mutate).toHaveBeenCalledOnce();
  expect(state.mutate.mock.calls[0]![0]).toEqual({
    bookingId: 'b-1',
    bookingRoomId: 'br-1',
    people: [
      { person: adult, age: 36, ageGroup: 'ADULT' as const },
      { person: child, age: 6, ageGroup: 'CHILD' as const },
    ].map((occupant) => toCheckInPerson({ key: 'k', kind: 'manual', ...occupant })),
  });
});

it('opens the primary guest as the booking guest and sends that profile only while the name stays', () => {
  let tree = render();
  expect(blocks(tree)[0]!.fields.fullName.value).toBe('Khách');
  expect(blocks(tree)[0]!.fields.phone.value).toBe('0901111122');
  change(tree, 0, { ...adult, fullName: 'Khách', phone: '' });
  tree = render();
  confirm(tree);
  expect(state.mutate.mock.calls.at(-1)![0].people).toEqual([
    expect.objectContaining({ fullName: 'Khách', guestId: 'g-1' }),
  ]);
  change(tree, 0, { ...adult, fullName: 'Khách khác', phone: '' });
  confirm(render());
  expect(state.mutate.mock.calls.at(-1)![0].people[0]).not.toHaveProperty('guestId');
});

it('opens a later room of the booking empty, with no profile to send', () => {
  state.rooms = [
    {
      id: 'br-2',
      status: 'CHECKED_IN',
      roomId: 'r-2',
      roomCode: '102',
      roomTypeId: 't-1',
      occupants: [{ guestId: 'g-1' }],
    },
  ];
  const tree = render();
  expect(blocks(tree)[0]!.fields.fullName.value).toBe('');
  change(tree, 0, { ...adult, fullName: 'Khách', phone: '' });
  confirm(render());
  expect(state.mutate.mock.calls.at(-1)![0].people[0]).not.toHaveProperty('guestId');
});

it('walks the room, the people and the money, and hands the room over from the last one', () => {
  state.hooks[OPENED_STEP] = 'room';
  const wizard = (tree: Node[]) => tree.find((node) => node.type === 'WizardSteps')!.props;
  const action = (tree: Node[]) => tree.find((node) => node.type === 'FormSubmit')!;
  let tree = render();
  expect(wizard(tree).labels).toEqual(['Chọn phòng', 'Người ở', 'Tiền']);
  expect(wizard(tree).step).toBe(1);
  expect(tree.some((node) => node.type === 'CheckInRoomStep')).toBe(true);
  expect(action(tree).props.children).toBe('Tiếp tục');
  expect(button(tree, 'Hủy')).toBeTruthy();
  state.hooks[OPENED_STEP] = 'money';
  tree = render();
  expect(tree.some((node) => node.type === 'CheckInMoneyStep')).toBe(true);
  expect(action(tree).props.children).toBe('Giao phòng {0}');
  expect(tree.some((node) => node.type === 'FormBack')).toBe(true);
  expect(button(tree, 'Hủy')).toBeUndefined();
});

it('shows an external PMS hotel no money: the people step hands the room over', () => {
  const tree = render(false);
  expect(tree.find((node) => node.type === 'WizardSteps')!.props.labels).toEqual(['Chọn phòng', 'Người ở']);
  expect(tree.find((node) => node.type === 'FormSubmit')!.props.children).toBe('Giao phòng {0}');
  expect(tree.some((node) => node.type === 'CheckInMoneyStep')).toBe(false);
});

it('never offers the removed money input or takes money on this screen', () => {
  state.hooks[OPENED_STEP] = 'money';
  expect(render().some((node) => node.type === 'PaymentPanel')).toBe(false);
});

it('opens the primary guest on the booking’s Người lưu trú, not the person who booked for them', () => {
  state.booker = { guestId: 'g-1', fullName: 'Nguyễn An', phone: '0901111111' };
  state.booking = {
    bookingForOther: true,
    stayingGuest: { guestId: 'g-2', fullName: 'Trần Bình', phone: '0902222222' },
  };
  const { fields } = blocks(render())[0]!;
  expect(fields.fullName.value).toBe('Trần Bình');
  expect(fields.phone.value).toBe('0902222222');
  // Only the name was known: it stays editable and counts as no unsaved input until the desk changes it.
  fields.fullName.onChange('Trần Bình An');
  expect(blocks(render())[0]!.fields.fullName.value).toBe('Trần Bình An');
});

it('asks which booked room first when several still wait, and has nothing to send until one is chosen', () => {
  state.hooks[OPENED_STEP] = 'room';
  state.rooms = [{ id: 'br-2', status: 'PENDING', roomId: null, roomCode: null, roomTypeId: 't-1', occupants: [] }];
  const tree = render();
  expect(tree.find((node) => node.type === 'CheckInRoomStep')!.props.row).toBeUndefined();
  expect(tree.find((node) => node.type === 'CheckInRoomStep')!.props.arrivals).toHaveLength(2);
  confirm(tree);
  expect(form(render()).errors).toMatchObject({ bookingRoomId: 'Chọn phòng nhận khách.' });
  expect(state.mutate).not.toHaveBeenCalled();
});
