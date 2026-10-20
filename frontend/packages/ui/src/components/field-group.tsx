import { useId, type ReactNode, type RefObject } from 'react';
import { YStack, type YStackProps } from 'tamagui';
import { FieldErrorText } from './form-controls';
import { useFieldFocusTarget } from './focus-field';
import { useFormFieldError, type FocusableControl } from './form-scope';

/**
 * A form value that is not a text input (a room list, a guest list, a set of choices): a focus target named
 * `label` for assistive technology, with the form's error for `name` under it. It adds no visual frame: the
 * children keep their own layout and spacing, and `gap` applies only between them and the error.
 * `control` is the ref of the one control inside that already carries `label` as its own name (a labelled input,
 * an OTP, a checkbox): the group then does not repeat the name, and a submit-time focus scrolls the group into view
 * and moves on to that control (on native it opens the keyboard), so the name is announced once.
 */
export function FieldGroup({
  name,
  label,
  error: givenError,
  control,
  gap = 8,
  children,
  ...stack
}: Omit<YStackProps, 'children'> & {
  name: string;
  label: string;
  error?: string;
  control?: RefObject<FocusableControl | null>;
  children: ReactNode;
}) {
  const id = useId();
  const target = useFieldFocusTarget({ name, id, control });
  const { error } = useFormFieldError(name, givenError);
  return (
    <YStack
      ref={target.frame}
      id={id}
      role="group"
      aria-label={control ? undefined : label}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      tabIndex={-1}
      outlineWidth={0}
      gap={error ? gap : 0}
      minWidth={0}
      {...stack}
    >
      {children}
      {error && <FieldErrorText id={`${id}-error`}>{error}</FieldErrorText>}
    </YStack>
  );
}
