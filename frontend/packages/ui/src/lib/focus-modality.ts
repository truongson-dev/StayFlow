/**
 * Which kind of input the person used last, published on `<html data-di-input="keyboard | pointer">`.
 *
 * Browsers decide `:focus-visible` for a script-made `focus()` by their own heuristics, and Safari paints the ring for
 * a trigger that an overlay refocuses after a tap. Focus rings therefore follow this document-level modality (the
 * model of React Aria's `useFocusVisible`): `restoreFocus` asks the browser not to show a ring after a pointer
 * press, and `interaction-feedback.ts` scales the ring paint with `--di-focus-ring-scale`, which `FocusModality`
 * sets to 0 for `data-di-input="pointer"`. Before any input, or after a key press, rings behave as the browser says.
 */
export type InputModality = 'keyboard' | 'pointer';

export const INPUT_MODALITY_ATTRIBUTE = 'data-di-input';

type ModalityDocument = Pick<Document, 'addEventListener' | 'removeEventListener'> & {
  documentElement: Pick<Element, 'getAttribute' | 'setAttribute' | 'removeAttribute'>;
};

const POINTER_EVENTS = ['pointerdown', 'mousedown', 'touchstart'] as const;
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock', 'OS']);

/** A key that moves or activates focus; a bare modifier or a Ctrl/Cmd/Alt shortcut says nothing about focus rings. */
export function isFocusKey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  return !MODIFIER_KEYS.has(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey;
}

/** The last modality seen by `trackInputModality`, or `undefined` before any input. */
export function inputModality(doc: Pick<ModalityDocument, 'documentElement'> = document): InputModality | undefined {
  const value = doc.documentElement.getAttribute(INPUT_MODALITY_ATTRIBUTE);
  return value === 'keyboard' || value === 'pointer' ? value : undefined;
}

const tracking = new WeakMap<object, () => void>();

/** Start publishing the modality of `doc`. Safe to call repeatedly; the returned function stops it again. */
export function trackInputModality(doc: ModalityDocument = document): () => void {
  const running = tracking.get(doc);
  if (running) return running;
  const publish = (modality: InputModality) => doc.documentElement.setAttribute(INPUT_MODALITY_ATTRIBUTE, modality);
  const onKey = (event: Event) => {
    if (isFocusKey(event as KeyboardEvent)) publish('keyboard');
  };
  const onPointer = () => publish('pointer');
  // Capture, so a handler that stops propagation (or moves focus) cannot hide the input that caused it.
  doc.addEventListener('keydown', onKey, true);
  for (const type of POINTER_EVENTS) doc.addEventListener(type, onPointer, true);
  const stop = () => {
    doc.removeEventListener('keydown', onKey, true);
    for (const type of POINTER_EVENTS) doc.removeEventListener(type, onPointer, true);
    doc.documentElement.removeAttribute(INPUT_MODALITY_ATTRIBUTE);
    tracking.delete(doc);
  };
  tracking.set(doc, stop);
  return stop;
}

/**
 * Give focus back to the control an overlay was opened from, with the ring the last input calls for: none after a
 * pointer press, one after a key press (`focusVisible`, honoured by current Chromium, Firefox and WebKit; a browser
 * that ignores it falls back to the document modality in `FocusModality`). Before any input the browser decides.
 */
export function restoreFocus(element: HTMLElement, options: FocusOptions = {}): void {
  const modality = inputModality(element.ownerDocument);
  if (!modality) {
    element.focus(options);
    return;
  }
  // `dialog.close()` has already refocused its opener as the browser sees fit, and an element that is focused already
  // ignores `focus()`: drop that focus so the ring is decided again.
  if (element.ownerDocument.activeElement === element) element.blur();
  element.focus({ ...options, focusVisible: modality === 'keyboard' } as FocusOptions);
}
