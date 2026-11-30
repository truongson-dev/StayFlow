import { describe, expect, it } from 'vitest';
import { radioFocusIndex, tabFocusIndex } from './tab-keyboard';

describe('horizontal tab keyboard navigation', () => {
  it('wraps arrows and jumps to the ends without activating a panel', () => {
    expect(tabFocusIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(tabFocusIndex('ArrowRight', 2, 3)).toBe(0);
    expect(tabFocusIndex('ArrowRight', 0, 3)).toBe(1);
    expect(tabFocusIndex('Home', 2, 3)).toBe(0);
    expect(tabFocusIndex('End', 0, 3)).toBe(2);
  });

  it('leaves vertical arrows, Tab and activation keys to the browser', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'Tab', 'Enter', ' ']) expect(tabFocusIndex(key, 1, 3)).toBeNull();
    expect(tabFocusIndex('ArrowLeft', 0, 1)).toBe(0);
    expect(tabFocusIndex('Home', 0, 0)).toBeNull();
  });
});

describe('radio group keyboard navigation', () => {
  it('walks the options with every arrow and wraps at the ends', () => {
    expect(radioFocusIndex('ArrowDown', 0, 3)).toBe(1);
    expect(radioFocusIndex('ArrowRight', 2, 3)).toBe(0);
    expect(radioFocusIndex('ArrowUp', 0, 3)).toBe(2);
    expect(radioFocusIndex('ArrowLeft', 1, 3)).toBe(0);
    expect(radioFocusIndex('Home', 2, 3)).toBe(0);
    expect(radioFocusIndex('End', 0, 3)).toBe(2);
  });

  it('leaves Tab and activation keys to the browser', () => {
    for (const key of ['Tab', 'Enter', ' ']) expect(radioFocusIndex(key, 1, 3)).toBeNull();
  });
});
