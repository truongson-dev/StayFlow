import type * as ReactModule from 'react';
import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

// The wheel is called as a function with its hooks stubbed, so the props it hands React Native can be read and driven.
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useRef: (initial: unknown) => ({ current: initial }),
  useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()],
  useEffect: () => undefined,
  useCallback: (callback: unknown) => callback,
  memo: (component: unknown) => component,
}));
vi.mock('react-native', () => ({
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  View: 'View',
  StyleSheet: { absoluteFill: { position: 'absolute' } },
}));
vi.mock('tamagui', () => ({ YStack: 'YStack' }));
vi.mock('./typography', () => ({ Text: 'Text' }));

import { YearWheel } from './year-wheel.native';
import { YEAR_WHEEL_ROW } from './year-wheel.types';

interface RowProps {
  year: number;
  onChoose: (year: number) => void;
}

const years = [1988, 1989, 1990, 1991, 1992];
const onValueChange = vi.fn();
const onChoose = vi.fn();

interface Parts {
  children: ReactElement<{
    contentOffset?: { x: number; y: number };
    onContentSizeChange?: unknown;
    pointerEvents?: unknown;
    style?: unknown;
    children?: ReactElement<RowProps>[];
  }>[];
}

const wheel = (value = 1990) =>
  YearWheel({ years, value, onValueChange, onChoose, label: 'Danh sách năm' }) as ReactElement<Parts>;
const overlay = () => wheel().props.children[0]!;
const scroller = (value?: number) => wheel(value).props.children.at(-1)!;
const rows = (value?: number) => scroller(value).props.children!;
const press = (element: ReactElement<RowProps>) => {
  const pressable = (element.type as (props: RowProps) => ReactElement<{ onPress: () => void }>)(element.props);
  pressable.props.onPress();
};

beforeEach(() => {
  onValueChange.mockClear();
  onChoose.mockClear();
});

it('chooses the year of a pressed row and does not merely scroll to it', () => {
  press(rows()[0]!);
  expect(onChoose).toHaveBeenCalledExactlyOnceWith(1988);
  expect(onValueChange).not.toHaveBeenCalled();
});

it('has a row per year, oldest first', () => {
  expect(rows().map((element) => element.props.year)).toEqual(years);
});

it('opens on the year of the value through contentOffset, not a scrollTo made before the content is laid out', () => {
  expect(scroller(1988).props.contentOffset).toEqual({ x: 0, y: 0 });
  expect(scroller(1990).props.contentOffset).toEqual({ x: 0, y: 2 * YEAR_WHEEL_ROW });
  expect(scroller(1992).props.contentOffset).toEqual({ x: 0, y: 4 * YEAR_WHEEL_ROW });
  expect(scroller().props.onContentSizeChange).toBeUndefined();
});

it('lets touches through the selection band by its style, not by a View prop', () => {
  expect(overlay().props.pointerEvents).toBeUndefined();
  expect(overlay().props.style).toEqual([
    { position: 'absolute' },
    { justifyContent: 'center', pointerEvents: 'none' },
  ]);
});
