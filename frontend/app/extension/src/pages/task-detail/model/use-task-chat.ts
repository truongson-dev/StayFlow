import { useEffect, useState } from 'react';
import { translateUi, useUiLanguage } from '@/shared/lib';

/**
 * The guest conversation replaces the task body: the shell's title and back button follow it, and a back press never
 * drops an unsent draft or an in-flight message silently.
 */
export function useTaskChat({
  allowed,
  onTitleChange,
  onBackChange,
}: {
  allowed: boolean;
  onTitleChange?: (title: string | null) => void;
  onBackChange?: (handler: (() => void) | null) => void;
}) {
  const language = useUiLanguage();
  const [open, setOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [navigation, setNavigation] = useState({ dirty: false, pending: false });
  useEffect(() => {
    if (!allowed) setOpen(false);
  }, [allowed]);
  useEffect(() => {
    onTitleChange?.(open ? translateUi('Trao đổi với khách') : null);
    onBackChange?.(
      open
        ? () => {
            if (navigation.pending) return;
            if (navigation.dirty) setDiscarding(true);
            else setOpen(false);
          }
        : null,
    );
    return () => {
      onBackChange?.(null);
      onTitleChange?.(null);
    };
  }, [open, navigation, onBackChange, onTitleChange, language]);
  return {
    open: open && allowed,
    discarding,
    navigation,
    show: () => setOpen(true),
    close: () => {
      setDiscarding(false);
      setOpen(false);
    },
    keepWriting: () => setDiscarding(false),
    setNavigation,
  };
}
