import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ToastViewport as Viewport } from 'tamagui';
import type { ToastPlacement } from './toast';

const EDGE = 16;

/** A modal makes its siblings inert, including popovers: host feedback inside the active dialog. */
export function ToastViewport({
  placement,
  label,
  revision,
  name,
}: {
  placement: ToastPlacement;
  label: string;
  revision: number;
  name: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<Element | null>(null);
  useEffect(() => {
    const update = () => {
      const dialogs = document.querySelectorAll('dialog:modal');
      setContainer(dialogs[dialogs.length - 1] ?? document.body);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    // A dialog closing in the same render leaves the layer in a detached container for a moment; the observer moves
    // it back to the page, and this effect runs again there.
    const host = ref.current;
    if (!host?.isConnected || !revision) return;
    host.hidePopover?.();
    host.showPopover?.();
  }, [revision, container]);
  if (!container) return null;
  return createPortal(
    <div
      ref={ref}
      popover="manual"
      data-toast-layer
      style={{
        border: 0,
        padding: 0,
        margin: 0,
        background: 'transparent',
        overflow: 'visible',
        pointerEvents: 'none',
      }}
    >
      <Viewport
        name={name}
        multipleToasts
        label={label}
        position="fixed"
        top={placement === 'bottom-right' ? undefined : EDGE}
        bottom={placement === 'bottom-right' ? EDGE : undefined}
        right={16}
        left={placement === 'top' ? 16 : undefined}
        width={placement === 'top' ? undefined : 400}
        maxWidth="calc(100vw - 32px)"
        alignItems={placement === 'top' ? 'center' : 'flex-end'}
        gap="$sm"
        zIndex={100000}
      />
    </div>,
    container,
  );
}
