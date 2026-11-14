import { useEffect, useState } from 'react';

/** Local draft updates immediately; only non-empty server searches wait for typing to settle. */
export function useTaskSearch(value: string) {
  const normalized = value.trim();
  const [settled, setSettled] = useState(normalized);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(normalized), 300);
    return () => clearTimeout(timer);
  }, [normalized]);
  return normalized ? settled : '';
}
