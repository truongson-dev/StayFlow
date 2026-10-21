import { createContext, useContext, useEffect, useId, type ComponentType, type ReactNode } from 'react';
import { isWeb, XStack, type XStackProps } from 'tamagui';
import { Button, type ButtonProps } from './button';
import { FormScope, type FormFieldRegistry } from './form-scope';
import type { Form as FormModel } from './submit-validation';
import { Text } from './typography';

/** What the actions of a `Form` use of its model, whatever its fields and steps. */
interface FormActions {
  busy: boolean;
  dirty: boolean;
  lastStep: boolean;
  submit: (onValid: () => void) => void;
  next: () => void;
  back: () => void;
}
interface FormContextValue {
  form: FormActions;
  onSubmit: () => void;
}
const FormContext = createContext<FormContextValue | null>(null);

/** The form around the nearest `Form` element; throws outside one, since its actions would do nothing. */
function useFormContext(): FormContextValue {
  const context = useContext(FormContext);
  if (!context) throw new Error('Form.Submit and Form.Back need a surrounding <Form>.');
  return context;
}

/**
 * Wires a `useForm` model to its fields and actions. It renders no element of its own (the form keeps its current
 * layout); `as="form"` adds a web `<form>` with `display: contents`, so Enter in a text field submits it too.
 */
function FormRoot({
  form,
  onSubmit,
  as,
  children,
}: {
  /** A `useForm` model; any of several models, e.g. the step a dialog shows, since only its actions are used. */
  form: FormActions & Pick<FormModel<string>, 'scope' | 'errors'>;
  onSubmit: () => void;
  as?: 'form';
  children: ReactNode;
}) {
  const value: FormContextValue = { form, onSubmit };
  const content = (
    <FormContext.Provider value={value}>
      <FormScope form={form}>{children}</FormScope>
    </FormContext.Provider>
  );
  if (as !== 'form' || !isWeb) return content;
  return (
    <form
      noValidate
      style={{ display: 'contents' }}
      onSubmit={(event) => {
        event.preventDefault();
        submitForm(value);
      }}
    >
      {content}
    </form>
  );
}

function submitForm({ form, onSubmit }: FormContextValue) {
  if (form.lastStep) form.submit(onSubmit);
  else form.next();
}

type ButtonLike = ComponentType<ButtonProps>;
type SubmitProps = Omit<ButtonProps, 'onPress' | 'disabled'> & {
  /** The button component the form already uses for this action, so it keeps its look; `Button` by default. */
  component?: ButtonLike;
  /** Edit forms: stays disabled until something changed (D4). */
  requireDirty?: boolean;
  /** Why the actor may not do this (a missing permission, a closed shift): disabled, with the reason shown (D5). */
  blocked?: string | false | null;
  /** Shown instead of the children while the form is busy. */
  busyLabel?: ReactNode;
  /** Extra non-validity lock, e.g. a query the action needs is still loading. */
  disabled?: boolean;
  children?: ReactNode;
};

/** The reason a blocked action cannot run, shown next to it and read with it (D5). */
function BlockedReason({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Text id={id} fontSize={12} lineHeight={16} color="$muted">
      {children}
    </Text>
  );
}

/**
 * The form's submit action. Never disabled for invalid input: a press reveals the problems (on a wizard's earlier
 * step it moves to the next step instead). Disabled only while busy, `blocked`, or untouched with `requireDirty`.
 */
function Submit({
  component: Component = Button,
  requireDirty,
  blocked,
  busyLabel,
  disabled,
  children,
  ...rest
}: SubmitProps) {
  const context = useFormContext();
  const reasonId = useId();
  const { form } = context;
  const locked = form.busy || !!blocked || !!disabled || (!!requireDirty && !form.dirty);
  return (
    <>
      <Component
        {...rest}
        disabled={locked}
        aria-describedby={blocked ? reasonId : undefined}
        onPress={() => submitForm(context)}
      >
        {form.busy && busyLabel !== undefined ? busyLabel : children}
      </Component>
      {blocked ? <BlockedReason id={reasonId}>{blocked}</BlockedReason> : null}
    </>
  );
}

/** A wizard's back action: the previous step, without validating; locked while busy. */
function Back({
  component: Component = Button,
  disabled,
  ...rest
}: Omit<ButtonProps, 'onPress' | 'disabled'> & { component?: ButtonLike; disabled?: boolean }) {
  const { form } = useFormContext();
  return <Component {...rest} disabled={form.busy || !!disabled} onPress={() => form.back()} />;
}

/**
 * The action row of a form that already has one: an `XStack` the caller sizes exactly like the row it replaces, so
 * the actions keep their geometry.
 */
function Actions(props: XStackProps) {
  return <XStack {...props} />;
}

/**
 * A part of a form with its own model (a guest inside a booking dialog): its fields register with the child model,
 * and the parent's `name` focuses the part's first invalid field.
 */
function SubForm<Field extends string>({
  form,
  parent,
  name,
  children,
}: {
  form: FormModel<Field>;
  parent: { scope: FormFieldRegistry };
  name: string;
  children: ReactNode;
}) {
  useEffect(
    () =>
      parent.scope.register(name, {
        focus: () => {
          const first = form.invalid[0];
          if (first) form.focus(first);
        },
      }),
    [parent.scope, name, form],
  );
  return <FormScope form={form}>{children}</FormScope>;
}

export const Form = Object.assign(FormRoot, { Submit, Back, Actions, SubForm });
