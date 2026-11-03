import * as React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import {
  emptyPerson,
  manualOccupant,
  manualPeopleFieldErrors,
  toCheckInPerson,
  type ManualPerson,
} from '@repo/features/check-in-stay';
import { manualPersonFields, personFieldOrder } from '@repo/features/check-in-stay';
import { receiveReservationInputSchema, receiveReservationFieldErrors } from '@repo/features/receive-reservation';
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(['DateField', 'Field', 'FormGrid', 'FormSection', 'Input'].map((name) => [name, name])),
  diidCompanyAsset: { xml: '<svg />' },
}));
vi.mock('@di/ui/desktop.web', () => ({ ChoiceField: 'ChoiceField' }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (key: string) => key, intl: 'vi-VN' }) }));
vi.mock('@/shared/platform', () => ({ createConsoleImagePreview: vi.fn() }));
import { OccupantFields } from '../../shared/ui';
const clear = { roomGone: false, checkOutAfterNow: true, overCapacity: false, earlyUndecided: false };
const request = { idempotencyKey: 'k', roomId: 'r1', checkOut: '2026-10-30T12:00:00+07:00' };
type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
afterEach(() => vi.unstubAllGlobals());
it('renders the headless fields once in canonical order with their bounds and transitions', () => {
  vi.stubGlobal('React', React);
  const onChange = vi.fn();
  const fields = manualPersonFields(
    { key: 'a', person: { ...emptyPerson(), documentNumber: '001090000001', stayPurpose: 'other' } },
    '2026-10-29',
    onChange,
  );
  const tree = nodes(
    OccupantFields({ title: 'Người ở 1', description: 'Mô tả', action: 'Xóa', disabled: false, fields }),
  );
  expect(tree.map((node) => node.props.name).filter(Boolean)).toEqual(personFieldOrder.map((field) => `a.${field}`));
  expect(tree[0]?.props).toMatchObject({ title: 'Người ở 1', description: 'Mô tả', action: 'Xóa' });
  expect(tree.find((node) => node.type === 'DateField')?.props).toMatchObject({ min: '1900-01-01', max: '2026-10-29' });
  const nationality = tree.find((node) => node.props.name === 'a.nationality')!;
  (nationality.props.onValueChange as (value: string) => void)('US');
  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({ nationality: 'US', documentType: 'passport', documentNumber: '' }),
  );
});
it('walks every schema issue produced by editable person fields and attaches it to exactly that block field', () => {
  const today = '2026-10-29';
  const ready: ManualPerson = {
    ...emptyPerson(),
    fullName: 'Nguyễn An',
    dateOfBirth: '1990-01-01',
    gender: 'male',
    address: '12 Lê Lợi',
    stayPurpose: 'leisure',
    documentNumber: '001090000001',
  };
  const variants: Partial<ManualPerson>[] = [
    { fullName: '' },
    { fullName: 'A'.repeat(121) },
    { dateOfBirth: 'not-a-date' },
    { nationality: 'USA' },
    { documentNumber: '1'.repeat(33) },
    { address: '' },
    { address: 'A'.repeat(301) },
    { phone: '1'.repeat(21) },
    { stayPurpose: 'other', stayPurposeDetail: 'A'.repeat(501) },
  ];
  const seen = new Set<string>();
  const leaves = (issues: ZodError['issues']): ZodError['issues'] =>
    issues.flatMap((issue) =>
      // These are typed occupants, so the identity branch is not an alternative the form can submit.
      issue.code === 'invalid_union'
        ? leaves(new ZodError(issue.errors[1]!).issues).map((leaf) => ({
            ...leaf,
            path: [...issue.path, ...leaf.path],
          }))
        : [issue],
    );
  for (const variant of variants) {
    const person = { ...ready, ...variant };
    const parsed = receiveReservationInputSchema.safeParse({
      ...request,
      people: [toCheckInPerson(manualOccupant('guest', person, today))],
    });
    expect(parsed.success).toBe(false);
    const errors = manualPeopleFieldErrors([{ key: 'guest', person }], today);
    for (const issue of leaves(parsed.error!.issues)) {
      expect(issue.path.slice(0, 2)).toEqual(['people', 0]);
      const field = String(issue.path[2]);
      seen.add(field);
      expect(Object.keys(errors).filter((key) => key === `guest.${field}`)).toHaveLength(1);
    }
    expect(receiveReservationFieldErrors({ ...clear, error: parsed.error })).not.toHaveProperty('people');
  }
  expect([...seen].sort()).toEqual([
    'address',
    'dateOfBirth',
    'documentNumber',
    'fullName',
    'nationality',
    'phone',
    'stayPurposeDetail',
  ]);
});
