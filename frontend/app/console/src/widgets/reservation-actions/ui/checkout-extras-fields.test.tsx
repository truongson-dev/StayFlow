import * as React from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import type { ChargeLineDraft } from '@repo/entities/booking';
const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
  useState: (value: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = value;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = next;
      },
    ];
  },
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    ['Button', 'Field', 'FormGrid', 'Input', 'Plus', 'Text', 'Trash2', 'ChevronDown', 'XStack', 'YStack'].map(
      (name) => [name, name],
    ),
  ),
);
vi.mock('@di/ui/desktop.web', () => ({ ChoiceField: 'ChoiceField' }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (key: string) => key }) }));
vi.mock('@/shared/lib', () => ({ newIdempotencyKey: () => 'new' }));
import { CheckoutExtrasFields } from './checkout-extras-fields';
type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const line: ChargeLineDraft = { key: 'fee', description: 'Damage', quantity: '1', unitAmount: '100000', vat: 'NONE' };
const render = (quantity: string) => {
  state.cursor = 0;
  return nodes(CheckoutExtrasFields({ lines: [{ ...line, quantity }], disabled: false, onChange: vi.fn() })).find(
    (node) => node.type === 'Field' && node.props.label === 'Số lượng',
  )!;
};
beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());
it('explains zero quantity inline after blur and clears the reason after correction', () => {
  expect(render('0').props.error).toBeUndefined();
  const input = (render('0').props.children as (control: unknown) => Node)({ id: 'quantity' });
  (input.props.onBlur as () => void)();
  const invalid = render('0');
  expect(invalid.props.error).toBe('Số lượng phải là số nguyên từ 1 đến 10.000.');
  const accessible = (invalid.props.children as (control: unknown) => Node)({
    id: 'quantity',
    describedBy: 'quantity-error',
    invalid: true,
  });
  expect(accessible.props).toMatchObject({ 'aria-describedby': 'quantity-error', 'aria-invalid': true });
  expect(render('1').props.error).toBeUndefined();
});
it.each(['-1', '1.5', '10001', 'abc'])('uses the existing quantity contract for %s', (quantity) => {
  const input = (render(quantity).props.children as (control: unknown) => Node)({ id: 'quantity' });
  (input.props.onBlur as () => void)();
  expect(render(quantity).props.error).toBe('Số lượng phải là số nguyên từ 1 đến 10.000.');
  expect(render('10000').props.error).toBeUndefined();
});
