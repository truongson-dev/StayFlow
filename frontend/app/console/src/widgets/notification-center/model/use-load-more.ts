import { useEffect, useRef, useState, type RefObject } from 'react';
import { observeVisibility } from '../lib/observe-visibility';

/**
 * Loads the next page when the list's end comes into view; the caller attaches the returned ref to a marker after the
 * last item. One page per sighting: while [enabled] is false (nothing left, a page loading, a failed load waiting for
 * its retry) nothing is watched, and each new page or re-enable watches again, so a page that leaves the marker in
 * view asks for the next one without scrolling.
 */
export function useLoadMore({
  enabled,
  root,
  itemCount,
  onLoadMore,
}: {
  enabled: boolean;
  /** The scrolling container the marker is seen inside. */
  root: RefObject<Element | null>;
  itemCount: number;
  onLoadMore(): void;
}) {
  const [marker, setMarker] = useState<Element | null>(null);
  // Asking for a page must not restart the watch, so the latest callback is read through a ref.
  const load = useRef(onLoadMore);
  load.current = onLoadMore;
  useEffect(() => {
    if (!enabled || !marker) return;
    return observeVisibility(marker, root.current, () => load.current());
  }, [enabled, marker, root, itemCount]);
  return setMarker;
}
