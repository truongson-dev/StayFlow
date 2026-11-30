import { useState } from 'react';
import { createFormFieldRegistry, type FormFieldRegistry } from './form-scope';

/** Some fields of a form: a list, or a test for dynamic names such as `guests.<key>.name`. */
export type FieldSet<Field extends string> = readonly Field[] | ((field: Field) => boolean);

/** A refused request. With `field` it shows on that field and takes focus; without one it is a form-level problem. */
export interface ServerProblem<Field extends string> {
  field?: Field;
  message: string;
}

export interface FormSteps<Field extends string, Step extends string> {
  /** Every step in the order the wizard shows them. */
  order: readonly Step[];
  current: Step;
  onStep: (step: Step) => void;
  /** The fields each step owns; pressing Next validates only the current step's fields (D3). */
  fields: Record<Step, FieldSet<Field>>;
}

export interface FormOptions<Field extends string, Step extends string = never> {
  /** The translated client problems of the current draft, recomputed every render; a missing entry is valid. */
  errors: Partial<Record<Field, string | undefined>>;
  /** Visual order of the fields: the first invalid one takes focus. */
  order: readonly Field[];
  /** Current field values. A server error stays on its field only while that value is the one last submitted. */
  values?: Partial<Record<Field, unknown>>;
  /** What a failed request said, mapped by the caller from `apiErrorField` or a known code. */
  server?: ServerProblem<Field> | readonly ServerProblem<Field>[] | null;
  /** A request is in flight: another submit is ignored and the wizard steps cannot be changed. */
  busy?: boolean;
  /** The draft differs from what is saved; `Form.Submit requireDirty` stays disabled until it does (D4). */
  dirty?: boolean;
  steps?: FormSteps<Field, Step>;
  /** Brings a field into view before it is focused, e.g. opens its collapsed section or the list page it is on. */
  reveal?: (field: Field) => void;
  /** This form is a part of another one: it registers under `field` there and shows its errors when that submits. */
  parent?: { form: Form<string, string>; field: string };
}

export interface Form<Field extends string, Step extends string = never> {
  /** True after the first submit attempt (any step); no error is shown before it. */
  attempted: boolean;
  /** The problems to show now, in `order`: client problems of attempted fields, then matching server errors. */
  errors: Partial<Record<Field, string>>;
  error: (field: Field) => string | undefined;
  /** Fields with a visible problem, in `order`. */
  invalid: readonly Field[];
  focus: (field: Field) => void;
  /** Registry handed to `FormScope`. */
  scope: FormFieldRegistry;
  /** Back to the untouched state, e.g. when a dialog reopens for another record. Stable across renders. */
  reset: () => void;
  /**
   * Run `onValid` when the draft (or only the fields in `only`) has no client problem; otherwise reveal the errors,
   * move a wizard to the first step with a problem and focus its first invalid field.
   */
  submit: (onValid: () => void, options?: { only?: FieldSet<Field> }) => void;
  busy: boolean;
  dirty: boolean;
  /** The first server problem that names no field; forms keep showing it the way they already do (toast). */
  formError?: string;
  /** Validate the current step and move to the next one when it is valid (D3). */
  next: () => void;
  back: () => void;
  /** Back at once; forward through every step in between, stopping at the first one with a problem. */
  goTo: (step: Step) => void;
  stepInvalid: (step: Step) => boolean;
  /** True on the last step, or always for a form without steps. */
  lastStep: boolean;
  /** Props for `WizardSteps`: 1-based like the component. Steps are locked only while busy. */
  wizard: { step: number; disabledSteps: readonly number[]; onChange: (step: number) => void };
}

/** How a platform schedules focus after the attempt renders and finds a field that no `FormScope` registered. */
export interface FormPlatform {
  schedule: (task: () => void) => void;
  /** Returns whether a control was found. */
  focusUnregistered: (field: string) => boolean;
}

const ALL = '*';
type Attempt<Field extends string> = {
  /** Attempted scopes: `*` for the whole form, a step name, or `only:<n>` for a partial submit. */
  scopes: readonly string[];
  only?: FieldSet<Field>;
  submitted?: Partial<Record<Field, unknown>>;
};
const untouched = <Field extends string>(): Attempt<Field> => ({ scopes: [] });

const inSet = <Field extends string>(set: FieldSet<Field>, field: Field) =>
  typeof set === 'function' ? set(field) : set.includes(field);
const isList = <Field extends string>(
  server: ServerProblem<Field> | readonly ServerProblem<Field>[],
): server is readonly ServerProblem<Field>[] => Array.isArray(server);
const problems = <Field extends string>(server: FormOptions<Field>['server']): readonly ServerProblem<Field>[] =>
  !server ? [] : isList(server) ? server : [server];

function warnMissing(field: string) {
  const env = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env?.NODE_ENV;
  if (env !== 'production') console.warn(`[@di/ui form] No control registered or found for field "${field}".`);
}

/** The engine behind `useForm`; platform hooks bind scheduling and the unregistered-field lookup. */
export function useSubmitValidationOn<Field extends string, Step extends string = never>(
  options: FormOptions<Field, Step>,
  platform: FormPlatform,
): Form<Field, Step> {
  const [attempt, setAttempt] = useState<Attempt<Field>>(untouched);
  const [scope] = useState(createFormFieldRegistry);
  // Stable across renders, so effects that reset the form on an outside event need not resubscribe.
  const [reset] = useState(() => () => setAttempt(untouched<Field>()));
  // What the server field problems said on the previous render, so a new one focuses its field once. Compared by
  // content: callers build the problem object on every render (a mutable box, not render state).
  const [seen] = useState<{ server: string }>(() => ({ server: '' }));
  const { errors: clientErrors, order, values, server, busy = false, dirty = false, steps, reveal, parent } = options;
  const parentAttempted = !!parent?.form.attempted;
  const attempted = attempt.scopes.length > 0 || parentAttempted;

  const stepOf = (field: Field) => steps?.order.find((step) => inSet(steps.fields[step], field));
  const shown = (field: Field) => {
    if (parentAttempted || attempt.scopes.includes(ALL)) return true;
    if (attempt.only && inSet(attempt.only, field)) return true;
    const step = stepOf(field);
    return !!step && attempt.scopes.includes(step);
  };
  const serverProblems = problems(server);
  const current = (field: Field) => !values || !attempt.submitted || Object.is(values[field], attempt.submitted[field]);
  const errors: Partial<Record<Field, string>> = {};
  for (const field of order) {
    const message =
      (shown(field) ? clientErrors[field] : undefined) ??
      serverProblems.find((problem) => problem.field === field && current(field))?.message;
    if (message) errors[field] = message;
  }
  const invalid = order.filter((field) => errors[field]);

  const focus = (field: Field) => {
    if (scope.focus(field)) return;
    if (reveal) {
      reveal(field);
      platform.schedule(() => {
        if (!scope.focus(field) && !platform.focusUnregistered(field)) warnMissing(field);
      });
      return;
    }
    if (!platform.focusUnregistered(field)) warnMissing(field);
  };

  // A server problem that was not there on the previous render takes focus, once, while its field still holds the
  // submitted value. The same problem rebuilt by a later render (a keystroke elsewhere, a refetch) is not new.
  const serverKey = JSON.stringify(
    serverProblems.flatMap((problem) => (problem.field ? [[problem.field, problem.message]] : [])),
  );
  if (serverKey !== seen.server) {
    seen.server = serverKey;
    const target = serverProblems.find((problem) => problem.field && current(problem.field))?.field;
    if (target && attempted) platform.schedule(() => focus(target));
  }

  const stepIndex = steps ? steps.order.indexOf(steps.current) : 0;
  const stepInvalid = (step: Step) =>
    !!steps && order.some((field) => !!clientErrors[field] && inSet(steps.fields[step], field));
  const attemptScope = (scopeName: string, only?: FieldSet<Field>) =>
    setAttempt((previous) => ({
      scopes: previous.scopes.includes(scopeName) ? previous.scopes : [...previous.scopes, scopeName],
      only: only ?? previous.only,
      submitted: values,
    }));
  const focusFirst = (test: (field: Field) => boolean) => {
    const first = order.find((field) => !!clientErrors[field] && test(field));
    if (first) platform.schedule(() => focus(first));
    return first;
  };
  /** Validates `step`; returns true when it has no problem. Shows its errors and focuses the first otherwise. */
  const validateStep = (step: Step) => {
    if (!steps || !stepInvalid(step)) return true;
    attemptScope(step);
    if (step !== steps.current) steps.onStep(step);
    focusFirst((field) => inSet(steps.fields[step], field));
    return false;
  };
  const goTo = (target: Step) => {
    if (!steps || busy) return;
    const to = steps.order.indexOf(target);
    if (to < 0 || to === stepIndex) return;
    if (to < stepIndex) return steps.onStep(target);
    for (let index = stepIndex; index < to; index += 1) if (!validateStep(steps.order[index]!)) return;
    steps.onStep(target);
  };
  const next = () => {
    if (!steps || busy) return;
    const following = steps.order[stepIndex + 1];
    if (following) goTo(following);
  };
  const back = () => {
    if (!steps || busy) return;
    const previous = steps.order[stepIndex - 1];
    if (previous) steps.onStep(previous);
  };

  return {
    attempted,
    errors,
    error: (field) => errors[field],
    invalid,
    focus,
    scope,
    reset,
    busy,
    dirty,
    formError: serverProblems.find((problem) => !problem.field)?.message,
    next,
    back,
    goTo,
    stepInvalid,
    lastStep: !steps || stepIndex === steps.order.length - 1,
    wizard: {
      step: stepIndex + 1,
      disabledSteps: busy && steps ? steps.order.map((_, index) => index + 1) : [],
      onChange: (step) => {
        const target = steps?.order[step - 1];
        if (target) goTo(target);
      },
    },
    submit(onValid, submitOptions) {
      if (busy) return;
      const only = submitOptions?.only;
      attemptScope(only ? `only:${typeof only === 'function' ? 'test' : only.join(',')}` : ALL, only);
      const first = order.find((field) => !!clientErrors[field] && (!only || inSet(only, field)));
      if (!first) return onValid();
      const step = stepOf(first);
      if (steps && step && step !== steps.current) steps.onStep(step);
      platform.schedule(() => focus(first));
    },
  };
}

/** After the attempt has painted (so a field that just appeared exists), or at once without a frame clock. */
export function afterPaint(task: () => void) {
  const frame = (globalThis as { requestAnimationFrame?: (callback: () => void) => unknown }).requestAnimationFrame;
  if (frame) frame(task);
  else task();
}

/**
 * Names for a list of repeated sub-forms (guests, rooms, lines): `name(key, 'phone')` is `guests.<key>.phone`, and
 * `order` lists every name in the visual order of `keys`, then of `sub`.
 */
export function formArray<Sub extends string>(prefix: string, keys: readonly string[], sub: readonly Sub[]) {
  const name = (key: string, field: Sub) => `${prefix}.${key}.${field}`;
  return { order: keys.flatMap((key) => sub.map((field) => name(key, field))), name };
}
