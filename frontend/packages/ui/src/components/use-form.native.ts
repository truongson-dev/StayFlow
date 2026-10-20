import { InteractionManager } from 'react-native';
import { useSubmitValidationOn, type Form, type FormOptions } from './submit-validation';

/**
 * Same API as the web hook. Native fields have no DOM id: only fields registered in a `FormScope` take focus, after
 * the press interaction settles so the keyboard opens cleanly; a `FormScrollHost` scrolls them into view first.
 */
export function useForm<Field extends string, Step extends string = never>(
  options: FormOptions<Field, Step>,
): Form<Field, Step> {
  return useSubmitValidationOn(options, {
    schedule: (task) => {
      InteractionManager.runAfterInteractions(task);
    },
    focusUnregistered: () => false,
  });
}
