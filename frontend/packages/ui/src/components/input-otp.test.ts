import { createElement, type PropsWithChildren } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InputOTP } from './input-otp';

const { cells } = vi.hoisted(() => ({
  cells: [] as Array<{
    value: string;
    onChangeText(text: string): void;
    onKeyPress(event: { nativeEvent: { key: string } }): void;
    focus: ReturnType<typeof vi.fn>;
  }>,
}));
vi.mock('tamagui', () => ({
  XStack: ({ children }: PropsWithChildren) => children,
  YStack: ({ children }: PropsWithChildren) => children,
  isWeb: false,
}));
vi.mock('./typography', () => ({ Text: 'span' }));
vi.mock('./input', () => ({
  Input: (props: Omit<(typeof cells)[number], 'focus'> & { ref(node: { focus(): void }): void }) => {
    const focus = vi.fn();
    props.ref?.({ focus });
    cells.push({ ...props, focus });
    return null;
  },
}));

function render(value: string) {
  cells.length = 0;
  const changed = vi.fn();
  const complete = vi.fn();
  renderToStaticMarkup(
    createElement(InputOTP, { segmented: true, length: 4, value, onChangeText: changed, onComplete: complete }),
  );
  return { changed, complete };
}
const backspace = { nativeEvent: { key: 'Backspace' } };
beforeEach(() => {
  cells.length = 0;
});

describe('native segmented OTP deletion', () => {
  it('deletes a filled cell and immediately focuses the preceding cell', () => {
    const { changed, complete } = render('0042');
    cells[3]!.onKeyPress(backspace);
    cells[3]!.onChangeText('');
    expect(changed).toHaveBeenCalledExactlyOnceWith('004');
    expect(cells[2]!.focus).toHaveBeenCalledOnce();
    expect(complete).not.toHaveBeenCalled();
  });
  it('deletes the previous digit from an empty cell without a second key press', () => {
    const { changed } = render('004');
    cells[3]!.onKeyPress(backspace);
    cells[3]!.onChangeText('');
    expect(changed).toHaveBeenCalledExactlyOnceWith('00');
    expect(cells[2]!.focus).toHaveBeenCalledOnce();
  });
  it('can erase consecutive digits and stays at the first cell when empty', () => {
    for (const value of ['0042', '004', '00', '0']) {
      const { changed } = render(value);
      cells[value.length - 1]!.onChangeText('');
      expect(changed).toHaveBeenCalledExactlyOnceWith(value.slice(0, -1));
      expect(cells[Math.max(0, value.length - 2)]!.focus).toHaveBeenCalledOnce();
    }
    const { changed } = render('');
    cells[0]!.onKeyPress(backspace);
    cells[0]!.onChangeText('');
    expect(changed).not.toHaveBeenCalled();
  });
  it('preserves paste, leading zeros, completion and advancing after a correction', () => {
    const pasted = render('');
    cells[0]!.onChangeText('0042');
    expect(pasted.changed).toHaveBeenCalledWith('0042');
    expect(pasted.complete).toHaveBeenCalledWith('0042');
    expect(cells[3]!.focus).toHaveBeenCalledOnce();
    const corrected = render('004');
    cells[2]!.onChangeText('5');
    expect(corrected.changed).toHaveBeenCalledWith('005');
    expect(cells[3]!.focus).toHaveBeenCalledOnce();
  });
});

describe('single native OTP field', () => {
  function single(value: string) {
    cells.length = 0;
    const changed = vi.fn();
    const complete = vi.fn();
    renderToStaticMarkup(
      createElement(InputOTP, { visualCells: true, length: 6, value, onChangeText: changed, onComplete: complete }),
    );
    expect(cells).toHaveLength(1);
    return { changed, complete };
  }
  it('accepts a pasted formatted code and preserves leading zeroes', () => {
    const { changed, complete } = single('');
    cells[0]!.onChangeText('00 42-19');
    expect(changed).toHaveBeenCalledExactlyOnceWith('004219');
    expect(complete).toHaveBeenCalledExactlyOnceWith('004219');
  });
  it('keeps native middle edits, range deletion and clear without moving focus', () => {
    for (const next of ['009219', '0019', '']) {
      const { changed } = single('004219');
      cells[0]!.onChangeText(next);
      expect(changed).toHaveBeenCalledExactlyOnceWith(next);
      expect(cells[0]!.focus).not.toHaveBeenCalled();
    }
  });
  it('does not complete twice for the same code or accept extra digits', () => {
    const { changed, complete } = single('004219');
    cells[0]!.onChangeText('0042199');
    expect(changed).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
  });
});
