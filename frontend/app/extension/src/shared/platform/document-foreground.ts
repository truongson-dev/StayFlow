import { useEffect, useState } from 'react';

/** Whether the extension page is visible to the person. */
export const isDocumentForeground = () => document.visibilityState === 'visible';

/** Calls the listener with whether the page is visible each time that changes; the result stops it. */
export function subscribeDocumentForeground(listener: (foreground: boolean) => void): () => void {
  const changed = () => listener(isDocumentForeground());
  document.addEventListener('visibilitychange', changed);
  return () => document.removeEventListener('visibilitychange', changed);
}

/** Whether the extension page is visible, following the browser as it changes. */
export function useDocumentForeground(): boolean {
  const [foreground, setForeground] = useState(isDocumentForeground);
  useEffect(() => {
    setForeground(isDocumentForeground());
    return subscribeDocumentForeground(setForeground);
  }, []);
  return foreground;
}
