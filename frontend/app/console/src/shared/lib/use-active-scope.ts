import { useCallback, useEffect, useRef } from 'react';

/** A mounted hotel workspace must stop accepting results after selection changes. */
export function useActiveScope(getScope: () => string | null) {
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  return useCallback(() => (active.current ? getScope() : null), [getScope]);
}
