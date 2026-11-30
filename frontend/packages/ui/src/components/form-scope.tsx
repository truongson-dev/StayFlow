import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';

/** How a registered field takes focus (and scrolls into view). */
export interface FieldFocusHandle {
  focus: () => void;
}

/** A control that takes focus: a web element or a native text input. */
export interface FocusableControl {
  focus?: (options?: { preventScroll?: boolean }) => void;
}

/**
 * What a named field registers for submit-time focus: its `name`, the DOM `id` of its frame (web) and, when the
 * focus belongs to a control inside the frame (the input of a `FieldGroup`), that control's ref.
 */
export interface FieldFocusTarget {
  name: string | undefined;
  id: string;
  control?: RefObject<FocusableControl | null>;
}

/**
 * Control refs for a list of `FieldGroup`s rendered from data: `control(key)` returns the same ref for a key on every
 * render, to attach to that row's control and pass to its group as `control`.
 */
export function useFieldControls<Control extends FocusableControl>() {
  const [refs] = useState(() => new Map<string, RefObject<Control | null>>());
  return (key: string) => {
    const known = refs.get(key);
    if (known) return known;
    const ref: RefObject<Control | null> = { current: null };
    refs.set(key, ref);
    return ref;
  };
}

/** Hands a control's element to a caller's ref, for a control that also keeps its own ref to it. */
export function setControlRef<Control>(ref: Ref<Control> | undefined, node: Control | null) {
  if (typeof ref === 'function') ref(node);
  else if (ref) ref.current = node;
}

/**
 * The fields of one form by name, so a submit attempt can focus the first invalid one. Created by `useForm`; fields
 * join through `FormScope` (or `Form`).
 */
export interface FormFieldRegistry {
  register: (name: string, handle: FieldFocusHandle) => () => void;
  focus: (name: string) => boolean;
  has: (name: string) => boolean;
}

export function createFormFieldRegistry(): FormFieldRegistry {
  const fields = new Map<string, FieldFocusHandle>();
  return {
    register(name, handle) {
      fields.set(name, handle);
      return () => {
        if (fields.get(name) === handle) fields.delete(name);
      };
    },
    focus(name) {
      const handle = fields.get(name);
      handle?.focus();
      return !!handle;
    },
    has: (name) => fields.has(name),
  };
}

/** What the fields of a form read from it: where to register, and the message to show under a named field. */
export interface FormScopeValue {
  scope: FormFieldRegistry;
  error?: (field: string) => string | undefined;
}

const FormScopeContext = createContext<FormScopeValue | null>(null);

/**
 * Puts the fields inside one form (dialog, page section, wizard step) in reach of its `useForm`: a named field
 * registers for focus and, when it gets no `error` prop, shows the form's error for its name inline.
 */
export function FormScope({
  form,
  children,
}: {
  /** A `useForm` model: its registry, and the problems shown now by field name. */
  form: { scope: FormFieldRegistry; errors?: Readonly<Partial<Record<string, string>>> };
  children: ReactNode;
}) {
  const { scope, errors } = form;
  const value: FormScopeValue = { scope, error: errors && ((field) => errors[field]) };
  return <FormScopeContext.Provider value={value}>{children}</FormScopeContext.Provider>;
}

/**
 * Registers a field under `name` in the surrounding `FormScope`. `Field`, `FormField` and the composites call it
 * with their `name` prop; a native screen with its own `TextInput` passes a handle that focuses its ref.
 */
export function useFormFieldFocus(name: string | undefined, focus: () => void) {
  const context = useContext(FormScopeContext);
  const scope = context?.scope;
  const latest = useRef(focus);
  latest.current = focus;
  useEffect(() => (scope && name ? scope.register(name, { focus: () => latest.current() }) : undefined), [scope, name]);
}

/**
 * The message a named field shows: its own `error` prop when given, otherwise the surrounding form's error for its
 * name.
 */
export function useFormFieldError(name: string | undefined, error: string | undefined) {
  const context = useContext(FormScopeContext);
  const fromForm = name && context?.error ? context.error(name) : undefined;
  return { error: error ?? fromForm };
}
