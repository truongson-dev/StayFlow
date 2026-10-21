import type { ZodError } from 'zod';
import type { Message } from '../i18n';

type Issue = ZodError['issues'][number];

/** One source-copy problem per form field; a field without an entry is valid. */
export type FieldErrors<Field extends string> = Partial<Record<Field, Message>>;

/**
 * What each field says when its value is refused: fixed copy, or copy chosen from the Zod issue (too short versus a
 * wrong character, for example). It says what is wrong and how to fix it, in Vietnamese source copy.
 */
export type FieldErrorCopy<Field extends string> = Readonly<Record<Field, Message | ((issue: Issue) => Message)>>;

/**
 * The leaf issues of a refusal: an `invalid_union` issue (no branch matched) stands for the issues of its branches,
 * with their paths under the union's own path, so a union of input shapes still points at a field.
 */
function leafIssues(issues: readonly Issue[], prefix: readonly PropertyKey[] = []): Issue[] {
  return issues.flatMap((issue) => {
    const path = [...prefix, ...issue.path];
    if (issue.code === 'invalid_union' && issue.errors.length)
      return issue.errors.flatMap((branch) => leafIssues(branch, path));
    return [{ ...issue, path }];
  });
}

/**
 * The first refusal of each field in `order`, worded by `copy`. Zod's own `issue.message` is never shown: it is
 * developer English. An issue belongs to the field `at` names for its path (by default the path's first key); every
 * issue the schema can raise must belong to a field, so the form never refuses a submit without saying where. One
 * that does not is a gap in the caller's mapping, named by a development warning.
 */
export function zodFieldErrors<Field extends string>(
  error: ZodError | null | undefined,
  order: readonly Field[],
  copy: FieldErrorCopy<Field>,
  at: (path: readonly PropertyKey[]) => Field | undefined = (path) => order.find((field) => field === path[0]),
): FieldErrors<Field> {
  if (!error) return {};
  const first = new Map<Field, Issue>();
  for (const issue of leafIssues(error.issues)) {
    const field = at(issue.path);
    if (field === undefined) warnUnplaced(issue);
    else if (!first.has(field)) first.set(field, issue);
  }
  const errors: FieldErrors<Field> = {};
  for (const field of order) {
    const issue = first.get(field);
    if (!issue) continue;
    const wording: Message | ((issue: Issue) => Message) = copy[field];
    errors[field] = typeof wording === 'function' ? wording(issue) : wording;
  }
  return errors;
}

function warnUnplaced(issue: Issue) {
  const env = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env?.NODE_ENV;
  if (env !== 'production')
    console.warn(
      `[field errors] No form field for the refusal at "${issue.path.join('.') || '(root)'}" (${issue.code}).`,
    );
}

/** Copy for a text field the schema caps: `Tối đa {n} ký tự.` with the schema's own limit when too long, else `other`. */
export const textFieldCopy =
  (other: Message) =>
  (issue: Issue): Message =>
    issue.code === 'too_big' ? { key: 'Tối đa {0} ký tự.', values: [Number(issue.maximum)] } : other;

/**
 * Field problems from a validator that reports codes (e.g. `GUEST_NAME_REQUIRED`): each code maps to the field it
 * concerns and its copy. Codes without an entry are left to the caller; the first code of a field wins.
 */
export function codesToFieldErrors<Field extends string, Code extends string>(
  codes: readonly Code[],
  copy: Readonly<Partial<Record<Code, { field: Field; message: Message }>>>,
): FieldErrors<Field> {
  const errors: FieldErrors<Field> = {};
  for (const code of codes) {
    const entry = copy[code];
    if (entry && !errors[entry.field]) errors[entry.field] = entry.message;
  }
  return errors;
}

/** Field problems in the reader's language, for `useForm`: `translate` is the app's message function. */
export function translateFieldErrors<Field extends string>(
  errors: FieldErrors<Field>,
  translate: (message: Message) => string,
): Partial<Record<Field, string>> {
  const text: Partial<Record<Field, string>> = {};
  for (const field of Object.keys(errors) as Field[]) {
    const problem = errors[field];
    if (problem) text[field] = translate(problem);
  }
  return text;
}
