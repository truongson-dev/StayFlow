import { useId, useRef, type ReactNode } from 'react';
import { Label, Text, YStack, useFormFieldFocus } from '@di/ui';

/**
 * Registers the block holding a declaration control under `name` in the surrounding form: a refused submit focuses
 * the block's first enabled control, without scrolling the fitted step.
 */
export function useDeclarationFocus(name: string | undefined) {
  const frame = useRef<unknown>(null);
  useFormFieldFocus(name, () => {
    const root = frame.current;
    if (!(root instanceof HTMLElement)) return;
    root
      .querySelector<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled])',
      )
      ?.focus({ preventScroll: true });
  });
  return frame;
}

/**
 * A labelled declaration field keeps its repair message beside the control. Callers link the actual control to
 * `<id>-error`; the surrounding form reveals errors only after an attempted progression, keeping untouched fields
 * quiet. `name` lets that form focus this field.
 */
export function DeclarationField({
  id,
  name,
  label,
  error,
  hint,
  required = false,
  children,
}: {
  id?: string;
  name?: string;
  label: string;
  error?: string | null;
  hint?: string | null;
  /** Presentation only: the caller marks the actual control aria-required using the existing field policy. */
  required?: boolean;
  children: ReactNode;
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const frame = useDeclarationFocus(name);
  return (
    <YStack ref={frame as never} gap="$xs" data-declaration-error={Boolean(error) || undefined}>
      <Label htmlFor={id}>
        {label}
        {required && (
          <Text color="$desktopDestructiveAction" aria-hidden={true}>
            {' '}
            *
          </Text>
        )}
      </Label>
      {children}
      {hint && (
        <Text id={`${fieldId}-hint`} variant="caption" muted>
          {hint}
        </Text>
      )}
      {error && (
        <Text
          id={`${fieldId}-error`}
          variant="caption"
          color="$desktopDestructiveAction"
          role="status"
          aria-live="polite"
          aria-atomic={true}
        >
          {error}
        </Text>
      )}
    </YStack>
  );
}
