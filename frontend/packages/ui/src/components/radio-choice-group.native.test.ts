import { expect, it, vi } from 'vitest';

vi.mock('tamagui', () => ({ XStack: 'XStack' }));
vi.mock('./radio-choice', () => ({ RadioChoice: 'RadioChoice' }));
import { RadioChoiceGroup } from './radio-choice-group.native';

type Element = { type: string; props: Record<string, unknown> & { children?: Element[] } };
const render = (value: string, onValueChange = vi.fn(), disabled = false) =>
  RadioChoiceGroup({
    label: 'Thời lượng',
    value,
    disabled,
    options: [
      { value: '4', label: '4 giờ' },
      { value: '8', label: '8 giờ' },
      { value: 'custom', label: 'Tùy chỉnh' },
    ],
    onValueChange,
  }) as unknown as Element;

it('is one named radio group that wraps its radios', () => {
  expect(render('').props).toMatchObject({
    accessibilityRole: 'radiogroup',
    accessibilityLabel: 'Thời lượng',
    flexWrap: 'wrap',
  });
});

it('marks only the chosen radio, and none while the value is empty', () => {
  const selected = (value: string) => (render(value).props.children as Element[]).map((radio) => radio.props.selected);
  expect(selected('8')).toEqual([false, true, false]);
  expect(selected('')).toEqual([false, false, false]);
});

it('reports the pressed option, including the chosen one, and disables every radio together', () => {
  const onValueChange = vi.fn();
  const radios = render('8', onValueChange, true).props.children as Element[];
  (radios[1]!.props.onSelect as () => void)();
  (radios[2]!.props.onSelect as () => void)();
  expect(onValueChange.mock.calls).toEqual([['8'], ['custom']]);
  expect(radios.every((radio) => radio.props.disabled === true)).toBe(true);
});
