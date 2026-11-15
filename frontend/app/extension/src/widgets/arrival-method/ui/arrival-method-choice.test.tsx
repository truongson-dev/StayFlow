import { expect, it, vi } from 'vitest';

vi.mock('@di/ui', () =>
  Object.fromEntries(['ChoiceTile', 'QrCode', 'Text', 'UserPen', 'XStack', 'YStack'].map((name) => [name, name])),
);
vi.mock('@/shared/lib', () => ({ translateUi: (key: string) => key, useUiLanguage: () => undefined }));
import { ArrivalMethodChoice } from './arrival-method-choice';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
/** The element tree of the chooser; the tiles are the shared `ChoiceTile`, tested in `@di/ui`. */
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
const tiles = (props: Partial<Parameters<typeof ArrivalMethodChoice>[0]> = {}) =>
  nodes(ArrivalMethodChoice({ onCode: vi.fn(), onManual: vi.fn(), ...props })).filter(
    (node) => node.type === 'ChoiceTile',
  );
const texts = (props: Partial<Parameters<typeof ArrivalMethodChoice>[0]> = {}) =>
  nodes(ArrivalMethodChoice({ onCode: vi.fn(), onManual: vi.fn(), ...props }))
    .filter((node) => node.type === 'Text')
    .map((node) => node.props.children);

it('offers the declaration code and typing by hand as two named tiles with their descriptions', () => {
  const found = tiles();
  expect(found.map((node) => node.props.title)).toEqual(['Mã khai báo', 'Nhập tay']);
  expect(found.map((node) => node.props.description)).toEqual([
    'Khách đã khai trước, nhập mã 6 ký tự',
    'Lễ tân gõ thông tin từ giấy tờ',
  ]);
});

it('moves to the code entry or to typing by hand, each tile to its own step', () => {
  const onCode = vi.fn();
  const onManual = vi.fn();
  const [code, manual] = tiles({ onCode, onManual });
  (manual!.props.onPress as () => void)();
  expect([onCode.mock.calls.length, onManual.mock.calls.length]).toEqual([0, 1]);
  (code!.props.onPress as () => void)();
  expect([onCode.mock.calls.length, onManual.mock.calls.length]).toEqual([1, 1]);
});

it('keeps a tile the desk may not use, disabled, with the reason', () => {
  const [code, manual] = tiles({ codeBlocked: 'Không có quyền xem bản khai báo.' });
  expect([code!.props.disabled, manual!.props.disabled]).toEqual([true, false]);
  expect(texts({ codeBlocked: 'Không có quyền xem bản khai báo.' })).toContain('Không có quyền xem bản khai báo.');
  expect(tiles({ manualBlocked: 'Không có quyền nhận phòng.' }).map((node) => node.props.disabled)).toEqual([
    false,
    true,
  ]);
});
