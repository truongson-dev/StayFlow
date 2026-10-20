import { describe, expect, it } from 'vitest';
import type { AriaNode, BrowserCandidate, BrowserObservation } from '../../../packages/shared/platform/index';
import { fingerprint } from '../../../packages/features/sync-pms/index';
import { createMasker } from './mask.mjs';
import {
  factHolds,
  factInModelView,
  piiExposure,
  promptBudget,
  screenIdentity,
  targeting,
  targetSurvival,
  type DomFrame,
  type ScreenTruth,
} from './metrics';

const limits = {
  maxSteps: 80,
  maxModelCalls: 300,
  maxDurationMs: 60_000,
  maxObservations: 300,
  maxContextChars: 32_000,
  recordSteps: 3,
  maxRunSteps: 400,
};

function candidate(ref: string, name: string, selector: string[] | null = [`#${ref}`]): BrowserCandidate {
  return { frameId: 0, ref, role: 'button', name, selector, ancestors: [{ role: 'main', name: '' }] };
}
function screen(title: string, buttons: BrowserCandidate[], extra: AriaNode[] = []): BrowserObservation {
  return {
    frames: [
      {
        frameId: 0,
        url: 'https://pms.test/app',
        documentId: 'document',
        revision: 1,
        tree: [
          { role: 'heading', level: 1, name: title },
          ...extra,
          ...buttons.map((item) => ({ role: item.role, name: item.name, ref: item.ref })),
        ],
        candidates: buttons,
      },
    ],
  };
}

describe('screenIdentity', () => {
  it('keeps one screen when refs and the exact page change and separates different screens', async () => {
    const rooms = screen('Rooms', [candidate('e1', 'Add room')]);
    const roomsLater = screen('Rooms', [{ ...candidate('e1', 'Add room'), ref: 'e9' }], ['01:31']);
    const bookings = screen('Bookings', [candidate('e1', 'Add room')]);
    const result = await screenIdentity([
      { screen: 'ROOMS', a: rooms, b: roomsLater },
      { screen: 'BOOKINGS', a: bookings, b: bookings },
    ]);
    expect(result.screens.map((item) => [item.stable, item.exactStable])).toEqual([
      [true, false],
      [true, true],
    ]);
    expect(result).toMatchObject({ stable: 2, total: 2, distinctPairs: 1, pairs: 1, collisions: [] });
  });

  it('reports structural drift as an unstable screen with the changed skeleton entries', async () => {
    const tab = (name: string) => ({ role: 'tab', name });
    const result = await screenIdentity([
      { screen: 'MAP', a: screen('Map', [], [tab('Sơ đồ')]), b: screen('Map', [], [tab('Danh sách')]) },
    ]);
    expect(result.screens[0]).toMatchObject({ stable: false, changedLines: 2 });
    expect(result.screens[0]!.examples).toEqual(['- tab:sơ đồ', '+ tab:danh sách']);
  });

  it('counts two screens that hash to one key as a collision', async () => {
    const same = screen('Same', []);
    const result = await screenIdentity([
      { screen: 'A', a: same, b: same },
      { screen: 'B', a: same, b: same },
    ]);
    expect(result).toMatchObject({ distinctPairs: 0, collisions: [['A', 'B']] });
  });
});

describe('targetSurvival', () => {
  const target = { label: 'save', role: 'button', name: 'Save' };
  it('resolves the learned locator to the same element on a later capture', async () => {
    const from = await fingerprint(screen('Edit', [candidate('e1', 'Save')]));
    const to = await fingerprint(
      screen('Edit', [candidate('e7', 'Cancel'), { ...candidate('e1', 'Save'), ref: 'e8' }]),
    );
    expect(targetSurvival(target, from, to)).toBe('EXACT');
  });
  it('separates a missing target, a duplicated target and a wrong hit', async () => {
    const from = await fingerprint(screen('Edit', [candidate('e1', 'Save', null)]));
    const renamed = await fingerprint(screen('Edit', [candidate('e1', 'Store', null)]));
    const twice = await fingerprint(
      screen('Edit', [candidate('e1', 'Save', null), { ...candidate('e1', 'Save', null), ref: 'e2' }]),
    );
    expect(targetSurvival(target, from, renamed)).toBe('MISS');
    expect(targetSurvival(target, from, twice)).toBe('AMBIGUOUS');
    expect(targetSurvival(target, twice, from)).toBe('ABSENT');
    // An icon control is learned by its place among its parent's icon controls and by its CSS path; on B that path
    // holds the other control while the place still holds it: the two disagree, so it is a miss, never a wrong hit.
    const unnamed = (ref: string, selector: string, role: string): BrowserCandidate => ({
      ...candidate(ref, '', [selector]),
      ancestors: [{ role, name: '' }],
    });
    const icon = { label: 'icon', role: 'button', name: '', ancestorRoles: ['main'] };
    const swapped = (selectors: [string, string]) =>
      screen('Edit', [unnamed('e1', selectors[0], 'main'), unnamed('e2', selectors[1], 'dialog')]);
    expect(
      targetSurvival(icon, await fingerprint(swapped(['#a', '#b'])), await fingerprint(swapped(['#b', '#a']))),
    ).toBe('MISS');
    // A control the page tree does not place is learned by its CSS path only: there the other control is a wrong hit.
    const unplaced = (observation: BrowserObservation): BrowserObservation => ({
      frames: observation.frames.map((frame) => ({
        ...frame,
        tree: frame.tree.filter((node) => typeof node === 'string' || !node.ref),
      })),
    });
    const before = await fingerprint(unplaced(swapped(['#a', '#b'])));
    const after = await fingerprint(unplaced(swapped(['#b', '#a'])));
    expect(targetSurvival(icon, before, after)).toBe('WRONG');
    expect(targetSurvival({ ...target, name: 'Delete' }, from, from)).toBe('ABSENT');
  });
  it('counts targets in both directions and the share of surviving candidates', async () => {
    const truth: ScreenTruth = { screen: 'EDIT', summary: '', targets: [target], facts: [] };
    const result = await targeting([
      { truth, a: screen('Edit', [candidate('e1', 'Save')]), b: screen('Edit', [candidate('e1', 'Store')]) },
    ]);
    expect(result.outcomes).toMatchObject({ EXACT: 0, MISS: 1, ABSENT: 1 });
    expect(result.all).toEqual({ candidates: 2, learnable: 2, survived: 0, records: 0 });
  });
  it('counts a control the engine cannot tell apart from another as not learnable', async () => {
    const twins = screen('Edit', [
      candidate('e1', 'Save', null),
      candidate('e2', 'Save', null),
      candidate('e3', 'Close'),
    ]);
    const result = await targeting([
      { truth: { screen: 'EDIT', summary: '', targets: [], facts: [] }, a: twins, b: twins },
    ]);
    expect(result.all).toEqual({ candidates: 6, learnable: 2, survived: 2, records: 0 });
  });
  it('replays a record by its key, never by its text, and counts records apart', async () => {
    const card = (ref: string, room: string, guest: string, id: string): BrowserCandidate => ({
      ...candidate(ref, '', null),
      role: 'generic',
      text: `${room} ${guest}`,
      attributes: { id },
    });
    const a = screen('Map', [card('e1', 'EXE801', 'Khách A', 'item-1'), card('e2', 'EXE802', 'Khách B', 'item-2')]);
    const b = screen('Map', [card('e7', 'EXE801', 'Trống', 'item-9'), card('e8', 'EXE802', 'Khách B', 'item-8')]);
    const room = { label: 'room', role: 'generic', name: '', text: 'EXE802 Khách B', rowKey: 'EXE802' };
    const [from, to] = await Promise.all([fingerprint(a), fingerprint(b)]);
    expect(targetSurvival(room, from, to)).toBe('EXACT');
    expect(targetSurvival({ ...room, rowKey: 'EXE80' }, from, to)).toBe('MISS');
    expect(targetSurvival({ ...room, rowKey: undefined }, from, to)).toBe('MISS');
    const truth: ScreenTruth = { screen: 'MAP', summary: '', targets: [], facts: [] };
    expect((await targeting([{ truth, a, b }])).all).toEqual({ candidates: 4, learnable: 0, survived: 0, records: 4 });
  });
});

describe('promptBudget', () => {
  it('drives the real runner on one screen without clicking and records model inputs', async () => {
    const observation = screen('Rooms', [candidate('e1', 'Add room'), candidate('e2', 'Rooms list')]);
    const record = await promptBudget(observation, 'Open the room list', limits);
    expect(record.describeChars).toBe((await fingerprint(observation)).canonical.length);
    expect(record.describeOverServerLimit).toBe(false);
    // Two candidates x CLICK/HOVER: four Guard denials, then the screen is exhausted.
    expect(record.deniedBeforeStop).toBe(4);
    expect(record.firstExplore).toMatchObject({ choices: 4, candidates: 2 });
    expect(record.outcome).toBe('EXHAUSTED');
    expect(record.maxPromptChars).toBeLessThanOrEqual(limits.maxContextChars);
    expect(record.modelInputs.join('\n')).toContain('Add room');
  });
  it('explores a busy screen to the end within the context limit: failed attempts stay bounded', async () => {
    const buttons = Array.from({ length: 60 }, (_, index) =>
      candidate(`e${index}`, `Control ${index} ${'x'.repeat(80)}`),
    );
    const record = await promptBudget(screen('Busy', buttons), 'Open the room list', {
      ...limits,
      maxModelCalls: 1000,
      maxContextChars: 12_000,
    });
    expect(record.code).toBeUndefined();
    expect(record.outcome).toBe('EXHAUSTED');
    expect(record.deniedBeforeStop).toBe(120);
    expect(record.maxPromptChars).toBeLessThanOrEqual(12_000);
  });
});

describe('piiExposure', () => {
  it('finds registered pseudonyms in model inputs by kind', () => {
    const masker = createMasker({ key: 'benchmark-test-key-0001', secrets: [], names: ['Trần Thị Mẫu'] });
    const masked = masker.mask('Trần Thị Mẫu 0900000111') as string;
    expect(piiExposure([masked, 'Phòng P.302'], masker.pseudonyms()).found).toEqual({ name: 1, phone: 1 });
    expect(piiExposure(['Phòng P.302'], masker.pseudonyms()).found).toEqual({});
  });
});

describe('factHolds', () => {
  const dom: DomFrame[] = [
    {
      url: 'https://pms.test/',
      elements: [
        { i: 0, p: -1, tag: 'div', cls: ['reception-item', 'dirty'], attrs: { id: 'card-1' } },
        { i: 1, p: 0, tag: 'h1', text: 'STD201' },
        { i: 2, p: -1, tag: 'span', text: 'STD202' },
        { i: 3, p: -1, tag: 'span', text: 'Tên gian hàng'.normalize('NFD') },
        { i: 4, p: -1, tag: 'input', attrs: { value: 'VND' } },
      ],
    },
  ];
  it('needs an exact own text and, when given, a class on the element or an ancestor', () => {
    expect(factHolds({ kind: 'room', value: 'STD201', text: 'STD201', ancestorClass: 'dirty' }, dom)).toBe(true);
    expect(factHolds({ kind: 'room', value: 'STD202', text: 'STD202', ancestorClass: 'dirty' }, dom)).toBe(false);
    expect(factHolds({ kind: 'room', value: 'STD20', text: 'STD20' }, dom)).toBe(false);
    expect(factHolds({ kind: 'room', value: 'STD201', text: 'STD201', ancestorId: 'card-1' }, dom)).toBe(true);
    expect(factHolds({ kind: 'room', value: 'STD202', text: 'STD202', ancestorId: 'card-1' }, dom)).toBe(false);
  });

  it('compares in NFC and can read an attribute instead of the own text', () => {
    expect(factHolds({ kind: 'hotel', value: 'name label', text: 'Tên gian hàng' }, dom)).toBe(true);
    expect(factHolds({ kind: 'hotel', value: 'currency', text: 'VND', attribute: 'value' }, dom)).toBe(true);
    expect(factHolds({ kind: 'hotel', value: 'currency', text: 'VND' }, dom)).toBe(false);
  });
});

describe('factInModelView', () => {
  const canonical = '{"role":"generic","name":"Chưa dọn STD201"}';
  it('needs the text and, for a class-borne status, the class in the canonical', () => {
    expect(factInModelView({ kind: 'room', value: 'STD201', text: 'STD201', ancestorId: 'card-1' }, canonical)).toBe(
      true,
    );
    expect(
      factInModelView(
        { kind: 'status', value: 'STD201 checked in', text: 'STD201', ancestorClass: 'checked-in' },
        canonical,
      ),
    ).toBe(false);
    expect(factInModelView({ kind: 'room', value: 'STD202', text: 'STD202' }, canonical)).toBe(false);
  });
});
