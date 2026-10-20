import { useRef } from 'react';
import type { TamaguiElement } from 'tamagui';
import { useFormFieldFocus, type FieldFocusTarget, type FocusableControl } from './form-scope';

/**
 * Scrolls the element with this DOM id to the middle of its scroller and focuses it, or `control` inside it when
 * given, without a second jump.
 */
export function focusFieldById(id: string, control?: FocusableControl | null): boolean {
  const element = (globalThis as { document?: Document }).document?.getElementById(id);
  if (!element) return false;
  element.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  (control?.focus ? control : element).focus?.({ preventScroll: true });
  return true;
}

/**
 * Registers a named field for submit-time focus. On web the frame is found by its DOM `id`; `frame` is only used by
 * the native variant, so callers attach it on both platforms. `control` is the caller's ref or a new one to attach.
 */
export function useFieldFocusTarget({ name, id, control }: FieldFocusTarget) {
  const frame = useRef<TamaguiElement | null>(null);
  const own = useRef<FocusableControl | null>(null);
  const input = control ?? own;
  useFormFieldFocus(name, () => focusFieldById(id, input.current));
  return { frame, control: input };
}
