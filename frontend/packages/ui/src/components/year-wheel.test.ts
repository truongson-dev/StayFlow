import { readFileSync } from 'node:fs';
import type * as ReactModule from 'react';
import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

// The wheel is called as a function with its hooks stubbed, so the handlers it hands the DOM can be driven without one.
const state = vi.hoisted(() => ({ refs: [] as { current: unknown }[] }));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useId: () => 'w',
  useRef: (initial: unknown) => {
    const ref = { current: initial };
    state.refs.push(ref);
    return ref;
  },
  useState: (initial: unknown) => [initial, vi.fn()],
  useEffect: () => undefined,
  useLayoutEffect: () => undefined,
  useCallback: (callback: unknown) => callback,
  memo: (component: unknown) => component,
}));

import { YearWheel } from './year-wheel';
import { YEAR_WHEEL_ROW } from './year-wheel.types';

interface WheelProps {
  role: string;
  style: Record<string, unknown>;
  children: ReactElement<RowProps>[];
  onKeyDown: (event: { key: string; preventDefault: () => void }) => void;
  onPointerDown: (event: { pointerId: number; pointerType: string; button: number; clientY: number }) => void;
  onPointerMove: (event: { pointerId: number; clientY: number }) => void;
  onPointerUp: (event: { pointerId: number }) => void;
}
interface RowProps {
  year: number;
  selected: boolean;
  onChoose: (year: number) => void;
}

const years = [1988, 1989, 1990, 1991, 1992];
const onValueChange = vi.fn();
const onChoose = vi.fn();

const wheel = (value = 1990) =>
  YearWheel({ years, value, onValueChange, onChoose, label: 'Danh sách năm' }) as ReactElement<WheelProps>;
const row = (element: ReactElement<RowProps>) => (element.type as (props: RowProps) => ReactElement)(element.props);
const key = (pressed: string) => {
  const event = { key: pressed, preventDefault: vi.fn() };
  wheel().props.onKeyDown(event);
  return event;
};

beforeEach(() => {
  state.refs = [];
  onValueChange.mockClear();
  onChoose.mockClear();
});

it('keeps the dragged year when restoring scroll snap repositions the previous snap target', () => {
  const ui = wheel();
  const node = {
    scrollTop: 2 * YEAR_WHEEL_ROW,
    style: {
      set scrollSnapType(value: string) {
        // Browsers can re-snap to the old target as soon as snapping is restored.
        if (value === '') node.scrollTop = 2 * YEAR_WHEEL_ROW;
      },
    },
    setPointerCapture: vi.fn(),
    scrollTo: vi.fn(),
  };
  state.refs[0]!.current = node;
  ui.props.onPointerDown({ pointerId: 1, pointerType: 'mouse', button: 0, clientY: 100 });
  ui.props.onPointerMove({ pointerId: 1, clientY: 100 + 2 * YEAR_WHEEL_ROW });
  ui.props.onPointerUp({ pointerId: 1 });
  expect(node.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  expect(onChoose).not.toHaveBeenCalled();
});

it('lists the years as options with the value selected', () => {
  const rows = wheel().props.children;
  expect(wheel().props.role).toBe('listbox');
  expect(rows.map((element) => element.props.year)).toEqual(years);
  expect(rows.filter((element) => element.props.selected).map((element) => element.props.year)).toEqual([1990]);
});

it('chooses the year of a tapped row, whatever the row in the band, and does not merely centre it', () => {
  const tapped = wheel().props.children[0]!;
  (row(tapped).props as { onClick: () => void }).onClick();
  expect(onChoose).toHaveBeenCalledExactlyOnceWith(1988);
  expect(onValueChange).not.toHaveBeenCalled();
});

it('chooses the year in the band on Enter and Space, and keeps the page from reacting to them', () => {
  for (const pressed of ['Enter', ' ']) {
    onChoose.mockClear();
    const event = key(pressed);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(1990);
    expect(event.preventDefault).toHaveBeenCalled();
  }
  expect(onValueChange).not.toHaveBeenCalled();
});

it('moves the band, not the choice, on the arrow, page, Home and End keys', () => {
  key('ArrowDown');
  expect(onValueChange).toHaveBeenLastCalledWith(1991);
  key('PageUp');
  expect(onValueChange).toHaveBeenLastCalledWith(1988);
  key('End');
  expect(onValueChange).toHaveBeenLastCalledWith(1992);
  expect(onChoose).not.toHaveBeenCalled();
});

it('leaves a key the wheel does not own to the browser', () => {
  const event = key('Tab');
  expect(event.preventDefault).not.toHaveBeenCalled();
  expect(onChoose).not.toHaveBeenCalled();
  expect(onValueChange).not.toHaveBeenCalled();
});

it('takes the row height from YEAR_WHEEL_ROW alone, which the stylesheet reads as --row', () => {
  expect(wheel().props.style).toMatchObject({ '--row': `${YEAR_WHEEL_ROW}px`, height: 7 * YEAR_WHEEL_ROW });
  const css = readFileSync(new URL('./year-wheel.module.css', import.meta.url), 'utf8');
  expect(css).toContain('var(--row)');
  expect(css).not.toMatch(/--row\s*:/);
});

it('draws the wheel in theme colours, with no colour of its own', () => {
  const css = readFileSync(new URL('./year-wheel.module.css', import.meta.url), 'utf8');
  expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  expect(css).not.toMatch(/var\(--[\w-]+,/);
});
