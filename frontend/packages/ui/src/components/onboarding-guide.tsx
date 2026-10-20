import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTheme } from 'tamagui';
import { OnboardingContent } from './onboarding-content';
import { useOnboardingTargets } from './onboarding-context';
import {
  guideMaxHeight,
  placeGuide,
  visibleGuideTarget,
  type GuideBox,
  type OnboardingGuideProps,
} from './onboarding-types';
import { useUiText } from '../i18n';
import { restoreFocus } from '../lib/focus-modality';
import styles from './onboarding-guide.module.css';

/** The viewport overlay deliberately uses measured positioning; the application stays in flex flow. */
export function OnboardingGuide(props: OnboardingGuideProps) {
  const targets = useOnboardingTargets();
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<GuideBox | null>(null);
  const [height, setHeight] = useState<number>();
  const [placement, setPlacement] = useState<{ x: number; y: number } | null>(null);
  const previousPlacement = useRef(placement);
  const [moving, setMoving] = useState(false);
  const theme = useTheme();
  const t = useUiText();
  const position = props.position === null ? null : Math.min(props.position, props.steps.length - 1);
  const step = position === null || position < 0 ? undefined : props.steps[position];
  const requestedOpen = props.position !== null;
  const [paused, setPaused] = useState(false);
  const open = requestedOpen && !paused;
  const dismiss = useRef(props.onPause ?? props.onSkip);
  dismiss.current = props.onPause ?? props.onSkip;
  useEffect(() => {
    if (!requestedOpen) return;
    const update = () => setPaused(Boolean(document.querySelector('dialog[open]:not([data-onboarding-guide])')));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    return () => observer.disconnect();
  }, [requestedOpen]);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!open || !node || document.querySelector('dialog[open]:not([data-onboarding-guide])')) return;
    const previous = document.activeElement as HTMLElement | null;
    node.showModal();
    return () => {
      node.close();
      if (previous?.isConnected && !document.querySelector('dialog[open]:not([data-onboarding-guide])'))
        restoreFocus(previous, { preventScroll: true });
    };
  }, [open]);
  useLayoutEffect(() => {
    setMoving(false);
    if (!open) return;
    // Place the first frame before enabling motion; opening never travels from a viewport corner.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setMoving(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);
  useLayoutEffect(() => {
    if (!open || !dialog.current?.open) return;
    dialog.current.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [open, position]);
  useLayoutEffect(() => {
    if (!open || !dialog.current?.open) return;
    const anchor = targets.get(step?.targetId ?? step?.id ?? '') as HTMLElement | undefined;
    const resolveTarget = () => {
      if (!anchor || !step?.targetSelector) return anchor;
      try {
        return anchor.querySelector<HTMLElement>(step.targetSelector) ?? anchor;
      } catch {
        return anchor;
      }
    };
    const target = resolveTarget();
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const place = () => {
      const target = resolveTarget();
      if (target) observer.observe(target);
      const rect = target?.getBoundingClientRect();
      const next = visibleGuideTarget(rect ?? null, { width: window.innerWidth, height: window.innerHeight });
      setBox((previous) =>
        previous?.x === next?.x &&
        previous?.y === next?.y &&
        previous?.width === next?.width &&
        previous?.height === next?.height
          ? previous
          : next,
      );
      const own = card.current?.getBoundingClientRect();
      setHeight(guideMaxHeight(next, { width: window.innerWidth, height: window.innerHeight }, own?.width ?? 360));
      const previous = previousPlacement.current;
      const nextPlacement =
        step && !next && previous
          ? {
              // A destination can mount after its route. Keep the card where it was while waiting for its anchor.
              x: Math.max(12, Math.min(previous.x, window.innerWidth - (own?.width ?? 360) - 12)),
              y: Math.max(12, Math.min(previous.y, window.innerHeight - (own?.height ?? 260) - 12)),
            }
          : placeGuide(
              next,
              { width: window.innerWidth, height: window.innerHeight },
              { width: own?.width ?? 360, height: own?.height ?? 260 },
            );
      previousPlacement.current = nextPlacement;
      setPlacement((previous) =>
        previous?.x === nextPlacement.x && previous?.y === nextPlacement.y ? previous : nextPlacement,
      );
    };
    const observer = new ResizeObserver(place);
    place();
    // A drawer can move a target through transforms without ResizeObserver firing.
    // Settle only during the short entrance motion; no persistent background frame loop.
    let frame = 0;
    const until = performance.now() + 300;
    const settle = () => {
      place();
      if (performance.now() < until) frame = requestAnimationFrame(settle);
    };
    frame = requestAnimationFrame(settle);
    if (anchor) observer.observe(anchor);
    if (target) observer.observe(target);
    if (card.current) observer.observe(card.current);
    const descendants = step?.targetSelector && anchor ? new MutationObserver(place) : null;
    if (anchor)
      descendants?.observe(anchor, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'class', 'style'],
      });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('transitionend', place, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      descendants?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('transitionend', place, true);
    };
  }, [open, step?.id, step?.targetId, step?.targetSelector, targets]);
  if (!open) return null;
  return (
    <dialog
      ref={dialog}
      data-onboarding-guide
      className={styles.overlay}
      aria-label={t('Hướng dẫn sử dụng StayFlow')}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (
          buttons.length &&
          ((event.shiftKey && current <= 0) || (!event.shiftKey && current === buttons.length - 1))
        ) {
          event.preventDefault();
          buttons[event.shiftKey ? buttons.length - 1 : 0]?.focus({ preventScroll: true });
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        dismiss.current();
      }}
    >
      <div
        className={styles.shade}
        style={
          box
            ? {
                clipPath: `polygon(0% 0%,0% 100%,100% 100%,100% 0%,0% 0%,${box.x}px ${box.y}px,${box.x + box.width}px ${box.y}px,${box.x + box.width}px ${box.y + box.height}px,${box.x}px ${box.y + box.height}px,${box.x}px ${box.y}px)`,
              }
            : undefined
        }
      />
      {box && (
        <div
          aria-hidden
          className={styles.spotlight}
          style={{ left: box.x, top: box.y, width: box.width, height: box.height, borderColor: theme.primary?.val }}
        />
      )}
      <div
        ref={card}
        data-onboarding-card
        data-moving={moving || undefined}
        data-positioned={placement !== null || undefined}
        aria-live="polite"
        className={styles.card}
        style={{
          transform: `translate3d(${placement?.x ?? 0}px, ${placement?.y ?? 0}px, 0)`,
          background: theme.background?.val,
          color: theme.color?.val,
        }}
      >
        <div className={styles.content}>
          <OnboardingContent
            {...props}
            step={step}
            position={position!}
            count={props.steps.length}
            maxHeight={height}
          />
        </div>
      </div>
    </dialog>
  );
}
