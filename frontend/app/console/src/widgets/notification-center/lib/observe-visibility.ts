/**
 * Calls [onVisible] once, the first time [target] is seen inside [root] (the viewport when null), a little before it
 * reaches the bottom edge. A target that is already in view reports right away. The returned function stops watching.
 */
export function observeVisibility(target: Element, root: Element | null, onVisible: () => void): () => void {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      onVisible();
    },
    { root, rootMargin: '0px 0px 48px 0px' },
  );
  observer.observe(target);
  return () => observer.disconnect();
}
