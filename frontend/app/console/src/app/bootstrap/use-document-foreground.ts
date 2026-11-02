import { useEffect, useState } from 'react';

/** Whether the Console tab is visible, so duty polling and timers run only while someone can see them. */
export function useDocumentForeground(): boolean {
  const [foreground, setForeground] = useState(true);
  useEffect(() => {
    const changed = () => setForeground(document.visibilityState === 'visible');
    changed();
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  return foreground;
}
