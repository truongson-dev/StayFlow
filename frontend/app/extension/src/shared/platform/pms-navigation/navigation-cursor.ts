/*
 * The visible cursor of PMS navigation: the receptionist sees where the engine hovers and clicks.
 * Injected into every in-scope frame with chrome.scripting.executeScript({ func: navigationCursor }) before the
 * navigation runtime, which reaches it as `globalThis.__diRoomNavigationCursor`.
 *
 * Visual transport only. Navigation keeps its own ref validation, Guard and click dispatch; this module never resolves
 * a selector or clicks. A cursor failure must never fail navigation, so every entry point swallows its own errors.
 * chrome.scripting serializes the function via toString(): it MUST stay self-contained (no imports, no outer scope).
 */
export function navigationCursor() {
  const holder = globalThis as unknown as Record<string, unknown>;
  if (holder.__diRoomNavigationCursor) return;

  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  const CURSOR_DEFAULT_WAIT_MS = 1500;
  const CURSOR_FLIGHT_MIN_MS = 400;
  const CURSOR_FLIGHT_MS_PER_PX = 1.5;
  const CURSOR_KEYFRAME_STEPS = 20;
  /* Backstop past a flight's own duration before the click proceeds. */
  const CURSOR_FLIGHT_GRACE_MS = 300;
  const CURSOR_DISMISS_FADE_MS = 250;
  /* The overlay never outlives its run: navigation dismisses it on every exit, and this idle timer is the safety net. */
  const CURSOR_IDLE_DISMISS_MS = 30_000;

  type CursorOverlay = {
    host: HTMLElement;
    /* Positioned wrapper: its translate() puts the ARROW TIP at (x, y). */
    group: HTMLElement;
    arrow: SVGSVGElement;
    chip: HTMLElement;
    /* Full-viewport layer inside the shadow root; ripples append here. */
    layer: HTMLElement;
    x: number;
    y: number;
  };
  let cursorOverlay: CursorOverlay | null = null;
  let cursorIdleTimer: number | null = null;

  /* The only way the overlay leaves the page: fade out, remove, forget. Idempotent; a missing overlay is a no-op. */
  const dismissCursorOverlay = (): void => {
    try {
      if (cursorIdleTimer !== null) {
        clearTimeout(cursorIdleTimer);
        cursorIdleTimer = null;
      }
      const overlay = cursorOverlay;
      cursorOverlay = null;
      if (!overlay || !overlay.host.isConnected) return;
      const host = overlay.host;
      host.style.transition = `opacity ${CURSOR_DISMISS_FADE_MS}ms ease`;
      /* Force a style flush so the transition reliably starts from 1. */
      void host.offsetWidth;
      host.style.opacity = '0';
      /* transitionend can be swallowed in a background tab, so a hard timeout removes the host either way. */
      window.setTimeout(() => host.remove(), CURSOR_DISMISS_FADE_MS + 100);
    } catch {
      /* Cosmetic only. */
    }
  };

  /* A crashed worker must not leave a stale arrow on the PMS page: every overlay use pushes the self-dismiss out. */
  const armCursorIdleTimer = (): void => {
    try {
      if (cursorIdleTimer !== null) clearTimeout(cursorIdleTimer);
      cursorIdleTimer = window.setTimeout(() => {
        cursorIdleTimer = null;
        dismissCursorOverlay();
      }, CURSOR_IDLE_DISMISS_MS);
    } catch {
      /* Cosmetic only. */
    }
  };

  /*
   * Lazily builds the overlay: a fixed full-viewport host with pointer-events:none at max z-index and a CLOSED shadow
   * root so PMS page CSS cannot restyle it. Inside: a pointer arrow and a caption chip anchored near it.
   */
  const ensureCursorOverlay = (): CursorOverlay | null => {
    try {
      if (cursorOverlay && cursorOverlay.host.isConnected) {
        armCursorIdleTimer();
        return cursorOverlay;
      }
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.setAttribute('data-stayflow-cursor', '');
      host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
      const shadow = host.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = [
        '.layer{position:absolute;inset:0;overflow:hidden}',
        '.cursor{position:absolute;left:0;top:0;will-change:transform}',
        /* Scale pulses from the tip so the point never drifts off target. */
        '.arrow{display:block;transform-origin:2px 2px;',
        'filter:drop-shadow(0 0 8px rgba(109,94,242,.55)) drop-shadow(0 2px 3px rgba(15,23,42,.4))}',
        '.chip{position:absolute;left:24px;top:34px;max-width:60vw;',
        'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
        'background:rgba(15,23,42,.92);color:#fff;',
        'font:600 12px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
        'padding:4px 10px;border-radius:999px;opacity:0;transition:opacity .2s ease}',
        '.ripple{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;',
        'border-radius:50%;border:2.5px solid rgba(109,94,242,.85);',
        'background:rgba(109,94,242,.18);animation:dio-ripple .5s ease-out forwards}',
        '@keyframes dio-ripple{from{transform:scale(.3);opacity:.95}to{transform:scale(1.7);opacity:0}}',
      ].join('');
      const layer = document.createElement('div');
      layer.className = 'layer';
      const group = document.createElement('div');
      group.className = 'cursor';
      /* Pointer arrow, TIP at (1,1) of the viewBox — the group's origin. */
      group.innerHTML =
        '<svg class="arrow" width="28" height="38" viewBox="0 0 14 19" ' +
        'fill="none" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M1 1 L1 15.4 L4.6 12.1 L6.8 17.2 L9.5 16 L7.3 11 L12.2 10.7 Z" ' +
        'fill="#6d5ef2" stroke="#fff" stroke-width="1" stroke-linejoin="round"/>' +
        '</svg>' +
        '<div class="chip"></div>';
      const arrow = group.querySelector('svg') as SVGSVGElement | null;
      const chip = group.querySelector('.chip') as HTMLElement | null;
      if (!arrow || !chip) return null;
      const x = Math.round(window.innerWidth / 2);
      const y = Math.round(window.innerHeight / 2);
      group.style.transform = `translate(${x}px, ${y}px)`;
      layer.appendChild(group);
      shadow.appendChild(style);
      shadow.appendChild(layer);
      (document.body ?? document.documentElement).appendChild(host);
      cursorOverlay = { host, group, arrow, chip, layer, x, y };
      armCursorIdleTimer();
      return cursorOverlay;
    } catch {
      return null;
    }
  };

  const cursorCaption = (overlay: CursorOverlay, text: string): void => {
    overlay.chip.textContent = text;
    overlay.chip.style.opacity = '1';
  };

  /* Click ripple at the arrow's tip, self-removing. */
  const cursorRipple = (overlay: CursorOverlay, x: number, y: number): void => {
    const ripple = document.createElement('div');
    ripple.className = 'ripple';
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    ripple.addEventListener('animationend', () => ripple.remove());
    overlay.layer.appendChild(ripple);
    /* Safety net for suspended animations (background tab). */
    setTimeout(() => ripple.remove(), 1_500);
  };

  /*
   * Flight to (x, y) driven by the Web Animations API. The velocity curve is v(x) = 1 - ((2/3)·x)^5, zero at x = 1.5s,
   * time-compressed for shorter flights; its normalized position integral is p(u) = (6u - u^6)/5, sampled into
   * CURSOR_KEYFRAME_STEPS+1 translate keyframes with linear inter-keyframe easing.
   */
  const cursorFlightTo = async (overlay: CursorOverlay, x: number, y: number, durationMs: number): Promise<void> => {
    const fromX = overlay.x;
    const fromY = overlay.y;
    const settle = () => {
      overlay.group.style.transform = `translate(${x}px, ${y}px)`;
      overlay.x = x;
      overlay.y = y;
    };
    /* A hidden document gets no rendering frames, so a Web Animation never settles: jump to the end instead. */
    if (
      typeof overlay.group.animate !== 'function' ||
      durationMs <= 0 ||
      (fromX === x && fromY === y) ||
      document.visibilityState === 'hidden'
    ) {
      settle();
      return;
    }
    const frames: Keyframe[] = [];
    for (let step = 0; step <= CURSOR_KEYFRAME_STEPS; step += 1) {
      const u = step / CURSOR_KEYFRAME_STEPS;
      const progress = (6 * u - u ** 6) / 5;
      frames.push({
        offset: u,
        transform: `translate(${fromX + (x - fromX) * progress}px, ${fromY + (y - fromY) * progress}px)`,
      });
    }
    const flight = overlay.group.animate(frames, { duration: durationMs, easing: 'linear', fill: 'forwards' });
    /* Subtle mid-flight scale pulse — a hint of motion trail, tip-anchored. */
    overlay.arrow.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.45 }, { transform: 'scale(1)' }],
      { duration: durationMs, easing: 'ease-in-out' },
    );
    /* If the tab turns hidden mid-flight `finished` stalls; the click must not wait for it. */
    await Promise.race([flight.finished.catch(() => undefined), sleep(durationMs + CURSOR_FLIGHT_GRACE_MS)]);
    settle();
    try {
      flight.cancel();
    } catch {
      /* Fine — the inline style above already pins the end position. */
    }
  };

  /*
   * Where the arrow lands for a target. A hidden target (0×0 rect) has no point, so the flight aims at the nearest
   * visible ancestor instead. Clamped into the viewport.
   */
  const cursorTargetPoint = (element: Element): { x: number; y: number } => {
    let candidate: Element | null = element;
    while (candidate) {
      const rect = candidate.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          x: Math.min(Math.max(rect.left + rect.width / 2, 4), window.innerWidth - 4),
          y: Math.min(Math.max(rect.top + rect.height / 2, 4), window.innerHeight - 4),
        };
      }
      candidate = candidate.parentElement;
    }
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };

  /* Scroll the target into view, then fly the arrow to it. Any overlay error is swallowed: the caller still acts. */
  const moveCursor = async (element: Element, label: string): Promise<void> => {
    try {
      if (element instanceof HTMLElement) element.scrollIntoView({ block: 'center', inline: 'center' });
      const overlay = ensureCursorOverlay();
      if (!overlay) return;
      if (label) cursorCaption(overlay, label);
      const { x, y } = cursorTargetPoint(element);
      const distance = Math.hypot(x - overlay.x, y - overlay.y);
      const durationMs = Math.min(
        CURSOR_DEFAULT_WAIT_MS,
        Math.max(CURSOR_FLIGHT_MIN_MS, distance * CURSOR_FLIGHT_MS_PER_PX),
      );
      await cursorFlightTo(overlay, x, y, durationMs);
    } catch {
      /* A cursor failure must never fail the click. */
    }
  };

  const showClickRipple = (): void => {
    try {
      if (cursorOverlay) cursorRipple(cursorOverlay, cursorOverlay.x, cursorOverlay.y);
    } catch {
      /* Cosmetic only. */
    }
  };

  holder.__diRoomNavigationCursor = { move: moveCursor, click: showClickRipple, dismiss: dismissCursorOverlay };
}
