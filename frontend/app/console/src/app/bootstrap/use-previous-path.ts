import { useState } from 'react';

/** The Console page shown before [path], or undefined while [path] is the first page of this visit. */
export function usePreviousPath(path: string): string | undefined {
  const [tracked, setTracked] = useState<{ current: string; previous?: string }>({ current: path });
  // Adjusting state while rendering is React's way to derive "previous" without an effect and an extra paint.
  if (tracked.current !== path) setTracked({ current: path, previous: tracked.current });
  return tracked.previous;
}
