import { useRef } from 'react';
import type { TamaguiElement } from 'tamagui';
import { useFormFieldFocus, type FieldFocusTarget, type FocusableControl } from './form-scope';
import { useFormScrollHost } from './form-scroll-context';

/** Native views have no DOM id: an unregistered field cannot be found, and a registered one focuses its own ref. */
export const focusFieldById: (id: string) => boolean = () => false;

/**
 * Registers a named field for submit-time focus: the surrounding `FormScrollHost` scrolls `frame` into view, then
 * `control` (a text input) takes focus and opens the keyboard. A control without `focus` (a select) is only revealed.
 * `control` is the caller's ref or a new one to attach.
 */
export function useFieldFocusTarget({ name, control }: FieldFocusTarget) {
  const frame = useRef<TamaguiElement | null>(null);
  const own = useRef<FocusableControl | null>(null);
  const input = control ?? own;
  const host = useFormScrollHost();
  useFormFieldFocus(name, () => {
    host?.reveal(frame.current);
    input.current?.focus?.();
  });
  return { frame, control: input };
}
