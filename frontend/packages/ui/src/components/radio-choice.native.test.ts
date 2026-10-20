import { expect, it, vi } from 'vitest';

vi.mock('./button', () => ({ Button: 'Button' }));
vi.mock('./typography', () => ({ Text: 'Text' }));
vi.mock('./radio-mark', () => ({ RadioMark: 'RadioMark' }));
import { RadioChoice } from './radio-choice.native';

type Element = { type: string; props: Record<string, unknown> & { children?: Element[] } };
const render = (props: Partial<Parameters<typeof RadioChoice>[0]> = {}) =>
  RadioChoice({ selected: false, label: 'Tính phụ thu', onSelect: vi.fn(), ...props }) as unknown as Element;

it('is a radio that tells a screen reader if it is chosen and if it is disabled', () => {
  expect(render({ selected: true }).props).toMatchObject({
    accessibilityRole: 'radio',
    accessibilityState: { checked: true, disabled: false },
  });
  expect(render({ disabled: true }).props).toMatchObject({
    disabled: true,
    accessibilityState: { checked: false, disabled: true },
  });
});

it('keeps the 44 dp touch target and lets a long label wrap instead of clipping', () => {
  const radio = render({ label: 'Tính theo phòng mới và giữ nguyên các đêm đã ở' });
  expect(radio.props).toMatchObject({ height: 'auto', minHeight: 44, minWidth: 0, flexShrink: 1 });
  const text = (radio.props.children as Element[]).find((child) => child.type === 'Text')!;
  expect(text.props).toMatchObject({ flexShrink: 1, minWidth: 0 });
  expect(text.props.numberOfLines).toBeUndefined();
});

it('reports a press as a choice', () => {
  const onSelect = vi.fn();
  (render({ onSelect }).props.onPress as () => void)();
  expect(onSelect).toHaveBeenCalledOnce();
});
