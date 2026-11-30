const MENU_GAP = 6;
const VIEWPORT_MARGIN = 8;
const MENU_MAX_HEIGHT = 280;

/**
 * Places a top-layer menu against its anchor inside the visual viewport: below the anchor unless only the space above
 * fits it, never wider than the viewport. `minWidth` lets a pill trigger open a wider menu, aligned to its `end`.
 */
export function placeAnchoredMenu(
  menu: HTMLElement,
  anchor: HTMLElement,
  { minWidth = 0, align = 'start' }: { minWidth?: number; align?: 'start' | 'end' } = {},
) {
  const box = anchor.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewportHeight = viewport?.height ?? window.innerHeight;
  const viewportTop = viewport?.offsetTop ?? 0;
  const viewportWidth = viewport?.width ?? window.innerWidth;
  const width = Math.min(Math.max(box.width, minWidth), viewportWidth - VIEWPORT_MARGIN * 2);
  const belowSpace = Math.max(0, viewportTop + viewportHeight - box.bottom - MENU_GAP - VIEWPORT_MARGIN);
  const aboveSpace = Math.max(0, box.top - viewportTop - MENU_GAP - VIEWPORT_MARGIN);
  const below = belowSpace >= Math.min(MENU_MAX_HEIGHT, menu.scrollHeight) || belowSpace >= aboveSpace;
  menu.style.width = `${width}px`;
  menu.style.maxHeight = `${Math.min(MENU_MAX_HEIGHT, below ? belowSpace : aboveSpace)}px`;
  const height = menu.getBoundingClientRect().height;
  Object.assign(menu.style, {
    left: `${Math.max(VIEWPORT_MARGIN, Math.min(align === 'end' ? box.right - width : box.left, viewportWidth - width - VIEWPORT_MARGIN))}px`,
    top: `${Math.max(viewportTop + VIEWPORT_MARGIN, below ? box.bottom + MENU_GAP : box.top - MENU_GAP - height)}px`,
  });
}

/** Calls `place` whenever the viewport or a scroller moves the anchor; returns the way to stop. */
export function followViewport(place: () => void) {
  window.visualViewport?.addEventListener('resize', place);
  window.visualViewport?.addEventListener('scroll', place);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  return () => {
    window.visualViewport?.removeEventListener('resize', place);
    window.visualViewport?.removeEventListener('scroll', place);
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
  };
}
