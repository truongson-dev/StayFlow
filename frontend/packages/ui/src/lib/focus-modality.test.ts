import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { filledInsetFocus, insetFocus, outsetFocus } from '../components/interaction-feedback';
import { FocusModality } from '../focus-modality';
import { inputModality, isFocusKey, restoreFocus, trackInputModality } from './focus-modality';

type Listener = (event: Record<string, unknown>) => void;

/** The part of a document the tracker touches, so the state machine runs without a browser. */
function fakeDocument() {
  const listeners = new Map<string, Set<Listener>>();
  const attributes = new Map<string, string>();
  const doc = {
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    removeEventListener: (type: string, listener: Listener) => listeners.get(type)?.delete(listener),
    documentElement: {
      getAttribute: (name: string) => attributes.get(name) ?? null,
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      removeAttribute: (name: string) => attributes.delete(name),
    },
  };
  const fire = (type: string, event: Record<string, unknown> = {}) =>
    listeners.get(type)?.forEach((listener) => listener(event));
  const count = () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0);
  return { doc: doc as unknown as Document, fire, count };
}

describe('input modality', () => {
  it('knows nothing before an input and then follows the last one', () => {
    const { doc, fire } = fakeDocument();
    trackInputModality(doc);
    expect(inputModality(doc)).toBeUndefined();
    fire('keydown', { key: 'Tab' });
    expect(inputModality(doc)).toBe('keyboard');
    fire('pointerdown');
    expect(inputModality(doc)).toBe('pointer');
    fire('keydown', { key: 'ArrowDown' });
    expect(inputModality(doc)).toBe('keyboard');
    fire('touchstart');
    expect(inputModality(doc)).toBe('pointer');
    fire('mousedown');
    expect(inputModality(doc)).toBe('pointer');
  });

  it('ignores a bare modifier and a Ctrl, Cmd or Alt shortcut, which say nothing about focus', () => {
    const { doc, fire } = fakeDocument();
    trackInputModality(doc);
    fire('pointerdown');
    for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']) fire('keydown', { key });
    fire('keydown', { key: 'c', ctrlKey: true });
    fire('keydown', { key: 'k', metaKey: true });
    fire('keydown', { key: 'f', altKey: true });
    expect(inputModality(doc)).toBe('pointer');
    expect(isFocusKey({ key: 'Tab', ctrlKey: false, metaKey: false, altKey: false })).toBe(true);
    expect(isFocusKey({ key: 'Shift', ctrlKey: false, metaKey: false, altKey: false })).toBe(false);
  });

  it('listens once per document and removes every listener and the attribute when stopped', () => {
    const { doc, fire, count } = fakeDocument();
    const stop = trackInputModality(doc);
    expect(trackInputModality(doc)).toBe(stop);
    expect(count()).toBe(4);
    fire('pointerdown');
    stop();
    expect(count()).toBe(0);
    expect(inputModality(doc)).toBeUndefined();
    expect(trackInputModality(doc)).not.toBe(stop);
  });
});

describe('restoreFocus', () => {
  function target(modality: 'keyboard' | 'pointer' | undefined, active = false) {
    const attributes = new Map(modality ? [['data-di-input', modality]] : []);
    const element = {
      ownerDocument: undefined as unknown,
      focus: vi.fn(),
      blur: vi.fn(),
    };
    element.ownerDocument = {
      documentElement: { getAttribute: (name: string) => attributes.get(name) ?? null },
      get activeElement() {
        return active ? element : null;
      },
    };
    return element;
  }

  it('focuses without a ring after a pointer press, keeping the caller options', () => {
    const element = target('pointer');
    restoreFocus(element as unknown as HTMLElement, { preventScroll: true });
    expect(element.focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false });
  });

  it('focuses with a ring after a key press', () => {
    const element = target('keyboard');
    restoreFocus(element as unknown as HTMLElement);
    expect(element.focus).toHaveBeenCalledWith({ focusVisible: true });
  });

  it('leaves the choice to the browser before any input', () => {
    const element = target(undefined);
    restoreFocus(element as unknown as HTMLElement, { preventScroll: true });
    expect(element.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(element.blur).not.toHaveBeenCalled();
  });

  it('drops a focus the browser already restored so the ring is decided again', () => {
    const element = target('pointer', true);
    restoreFocus(element as unknown as HTMLElement);
    expect(element.blur.mock.invocationCallOrder[0]!).toBeLessThan(element.focus.mock.invocationCallOrder[0]!);
    expect(element.focus).toHaveBeenCalledWith({ focusVisible: false });
  });
});

describe('focus ring paint', () => {
  it('scales every Tamagui ring with the modality variable', () => {
    const width = 'calc(2px * var(--di-focus-ring-scale, 1))';
    expect(insetFocus.boxShadow).toBe(`inset 0 0 0 ${width} var(--primary)`);
    expect(filledInsetFocus.boxShadow).toBe(`inset 0 0 0 ${width} var(--primaryForeground)`);
    expect(outsetFocus.outlineWidth).toBe(width);
    expect(outsetFocus.boxShadow).toBe('none');
  });

  it('retracts the scale after a pointer press only', () => {
    const markup = renderToStaticMarkup(createElement(FocusModality));
    expect(markup).toContain(":root[data-di-input='pointer'] { --di-focus-ring-scale: 0; }");
    expect(markup).not.toContain('keyboard');
  });
});
