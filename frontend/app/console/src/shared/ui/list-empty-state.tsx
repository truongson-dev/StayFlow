import { EmptyState } from '@di/ui';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';

/**
 * What a Console list says while it has no record at all: a title, one line on what the tab is for, the first real
 * step and its button. `step` is left out for a viewer who cannot take it, so nobody is told to do what the screen
 * will not let them; `note` is a line that stays true for everyone, such as where the records come from.
 * A list narrowed by a search or filter never uses this; it says no result matches.
 */
export function ListEmptyState({
  title,
  message,
  note,
  step,
}: {
  title: string;
  message: string;
  note?: string;
  step?: { hint: string; label: string; onPress: () => void };
}) {
  return (
    <EmptyState
      illustration={<OperationsEmptyIllustration kind="desk" />}
      title={title}
      message={message}
      hint={step?.hint ?? note}
      action={step && { label: step.label, onPress: step.onPress }}
    />
  );
}
