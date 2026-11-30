import { focusFieldById } from './focus-field';
import { afterPaint, useSubmitValidationOn, type Form, type FormOptions } from './submit-validation';

/**
 * Submit-time validation for a form (D1–D5): the action stays enabled, a press with problems reveals every inline
 * error and focuses the first invalid field (scrolled to the middle of its scroller); errors then follow edits live.
 * A field outside any `FormScope` is found by a DOM id equal to its name.
 */
export function useForm<Field extends string, Step extends string = never>(
  options: FormOptions<Field, Step>,
): Form<Field, Step> {
  return useSubmitValidationOn(options, { schedule: afterPaint, focusUnregistered: focusFieldById });
}
