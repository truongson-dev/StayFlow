// Browser replacement for the native dialog contract: hidden while [visible] is false, [onDismissed] once it is gone.
import { useEffect, useRef, type ComponentProps } from 'react';
import { ContentDialog as WebContentDialog } from '../../../packages/ui/src/components/option-dialog.web';
export { useDialogChoice } from '../../../packages/ui/src/components/use-dialog-choice';
export function ContentDialog({
  visible = true,
  onDismissed,
  ...props
}: ComponentProps<typeof WebContentDialog> & { visible?: boolean; onDismissed?: () => void }) {
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (wasVisible.current && !visible) onDismissed?.();
    wasVisible.current = visible;
  }, [visible, onDismissed]);
  return visible ? <WebContentDialog {...props} /> : null;
}
