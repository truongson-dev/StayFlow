import { useCallback, useEffect, useState } from 'react';

/**
 * The layout viewport: the screen the page lays out in. An on-screen keyboard does not change it.
 *
 * Do not read `visualViewport` here. When the keyboard opens, iOS Safari keeps the layout viewport, shrinks the
 * visual one and pans it (`offsetTop`); a shell sized from `visualViewport` stays anchored at the document top, so
 * it is pushed past the status bar and leaves the rest of the screen blank. The guest PWA instead keeps its full
 * height (`interactive-widget=resizes-visual`, set in `app/layout.tsx`, makes Android Chrome do the same): the keyboard
 * overlays the bottom, and the browser's own focus-scroll brings the focused field above it, scrolling the inner
 * scroll areas first. Sizes derived from this hook therefore never re-paginate or collapse while typing.
 */
export function useGuestViewport() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const update = () => {
      const width = Math.round(window.innerWidth);
      const height = Math.round(window.innerHeight);
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);
  return size;
}

/** Measure a flex slot so content pagination follows real available space, not device guesses. */
export function useElementSize<T extends HTMLElement = HTMLDivElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const ref = useCallback((next: unknown) => {
    setElement(next instanceof HTMLElement ? (next as T) : null);
  }, []);
  useEffect(() => {
    if (!element) return;
    const update = () => {
      const width = Math.floor(element.clientWidth);
      const height = Math.floor(element.clientHeight);
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref, ...size };
}
