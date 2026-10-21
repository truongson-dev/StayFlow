import { useRef, useState } from 'react';

/**
 * A choice made inside a dialog that must run only once the dialog has finished closing, such as opening the camera,
 * the photo library or a document picker. iOS cannot present a native sheet while the dialog's modal is still
 * dismissing: the presentation is dropped and the picker's promise never settles. Spread [dialog] on a
 * `ContentDialog` that stays mounted; [choose] hides it and [run] fires when it reports it is gone. [Context] is what
 * the dialog was opened for (the item being replaced) and reaches [run] with the choice. Closing the dialog without a
 * choice, or leaving the screen before it is gone, runs nothing.
 */
export function useDialogChoice<Choice, Context = void>(run: (choice: Choice, context: Context) => void) {
  const [opened, setOpened] = useState<{ context: Context } | null>(null);
  const chosen = useRef<{ choice: Choice; context: Context } | null>(null);
  return {
    open: (context: Context) => setOpened({ context }),
    choose: (choice: Choice) => {
      if (!opened || chosen.current) return;
      chosen.current = { choice, context: opened.context };
      setOpened(null);
    },
    dialog: {
      visible: opened !== null,
      onClose: () => {
        chosen.current = null;
        setOpened(null);
      },
      onDismissed: () => {
        const next = chosen.current;
        chosen.current = null;
        if (next) run(next.choice, next.context);
      },
    },
  };
}
