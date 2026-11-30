import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTheme } from 'tamagui';
import { restoreFocus } from '../lib/focus-modality';
import styles from './blocking-dialog-frame.module.css';

/** Native browser modal provides focus trapping and inertness; there is intentionally no dismiss action. */
export function BlockingDialogFrame({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const theme = useTheme();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = dialog.ownerDocument.activeElement;
    dialog.showModal();
    dialog.focus();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) restoreFocus(previous);
    };
  }, []);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      aria-describedby={id}
      className={styles.frame}
      style={{ backgroundColor: theme.background.val, color: theme.color.val }}
      onCancel={(event) => event.preventDefault()}
    >
      <div id={id}>{children}</div>
    </dialog>
  );
}
