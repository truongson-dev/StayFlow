import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'tamagui';

export interface CartTransferFlight {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/** One decorative transfer after a confirmed local action. The caller owns counts and announcements. */
export function CartTransfer({
  flight,
  onComplete,
}: {
  flight: CartTransferFlight | null;
  onComplete?: (id: string) => void;
}) {
  const theme = useTheme();
  const node = useRef<SVGSVGElement>(null);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    if (!flight) return;
    const element = node.current;
    if (!element?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      complete.current?.(flight.id);
      return;
    }
    const { from, to } = flight;
    const at = (x: number, y: number, scale: number, angle: number) =>
      `translate(${x - 18}px, ${y - 18}px) scale(${scale}) rotate(${angle}deg)`;
    const animation = element.animate(
      [
        { transform: at(from.x, from.y, 1, -10), opacity: 1, offset: 0 },
        {
          transform: at(from.x + (to.x - from.x) * 0.45, Math.min(from.y, to.y) - 48, 1.1, 8),
          opacity: 1,
          offset: 0.45,
        },
        { transform: at(to.x, to.y, 0.35, 0), opacity: 0, offset: 1 },
      ],
      { duration: 620, easing: 'cubic-bezier(.2,.65,.35,1)', fill: 'forwards' },
    );
    let live = true;
    void animation.finished
      .catch(() => undefined)
      .finally(() => {
        if (live) complete.current?.(flight.id);
      });
    return () => {
      live = false;
      animation.cancel();
    };
  }, [flight]);
  if (!flight || typeof document === 'undefined') return null;
  return createPortal(
    <svg
      ref={node}
      data-cart-transfer
      viewBox="0 0 36 36"
      width="36"
      height="36"
      aria-hidden="true"
      focusable="false"
      // Deliberate viewport overlay: a flying token must cross layout regions without displacing content.
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        zIndex: 10000,
        pointerEvents: 'none',
        transform: `translate(${flight.from.x - 18}px, ${flight.from.y - 18}px)`,
      }}
    >
      <circle cx="18" cy="18" r="17" fill={theme.operationsAccentThemed.get()} />
      <path
        d="M11 13h14l2 14H9Z"
        fill={theme.desktopCautionBorder.get()}
        stroke={theme.surfaceWhite.get()}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M14 14v-3a4 4 0 0 1 8 0v3"
        fill="none"
        stroke={theme.surfaceWhite.get()}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>,
    document.body,
  );
}
