import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { XStack, YStack } from 'tamagui';
import { Button } from './button';
import { restoreFocus } from '../lib/focus-modality';
import { Text } from './typography';

/** Browser top-layer modal. Media loading and URL disposal belong to the caller. */
export function MediaViewer({
  name,
  url,
  kind,
  closeLabel,
  downloadLabel,
  zoomInLabel,
  zoomOutLabel,
  onClose,
  onError,
  errorMessage,
}: {
  name: string;
  url: string;
  kind: 'image' | 'video';
  closeLabel: string;
  downloadLabel: string;
  zoomInLabel: string;
  zoomOutLabel: string;
  onClose: () => void;
  onError?: () => void;
  /** Translated caller feedback kept inside the active preview dialog. */
  errorMessage?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(1);
  const points = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ distance: number; x: number; y: number } | null>(null);
  const currentZoom = useRef(1);
  const viewport = useRef<HTMLDivElement>(null);
  const pendingScroll = useRef<{ left: number; top: number } | null>(null);
  function changeZoom(value: number, focus?: { x: number; y: number }) {
    const next = Math.max(1, Math.min(4, value));
    const element = viewport.current;
    if (element) {
      const rect = element.getBoundingClientRect();
      const x = focus ? focus.x - rect.left : element.clientWidth / 2;
      const y = focus ? focus.y - rect.top : element.clientHeight / 2;
      const ratio = next / currentZoom.current;
      pendingScroll.current = { left: (element.scrollLeft + x) * ratio - x, top: (element.scrollTop + y) * ratio - y };
    }
    currentZoom.current = next;
    setZoom(next);
  }
  useLayoutEffect(() => {
    if (pendingScroll.current && viewport.current) viewport.current.scrollTo(pendingScroll.current);
    pendingScroll.current = null;
  }, [zoom]);
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (previous instanceof HTMLElement && previous.isConnected) restoreFocus(previous);
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={name}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      style={{
        position: 'fixed',
        insetInlineStart: 0,
        insetInlineEnd: 'var(--di-dialog-inline-end, 0px)',
        margin: 'auto',
        padding: 0,
        border: 0,
        borderRadius: 12,
        width: 'calc(100vw - var(--di-dialog-inline-end, 0px) - 16px)',
        maxWidth: 1100,
        height: 'calc(100dvh - 16px)',
        maxHeight: 'none',
        overflow: 'hidden',
      }}
    >
      <YStack height="100%" backgroundColor="$background">
        <XStack padding={12} gap={8} alignItems="center" flexShrink={0}>
          <Text flex={1} minWidth={0} numberOfLines={1} fontWeight="600">
            {name}
          </Text>
          <Button intent="outline" onPress={onClose}>
            {closeLabel}
          </Button>
        </XStack>
        {errorMessage && (
          <Text
            role="alert"
            variant="caption"
            color="$actionDanger"
            paddingHorizontal={12}
            paddingBottom={8}
            flexShrink={0}
          >
            {errorMessage}
          </Text>
        )}
        <div
          ref={viewport}
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            display: 'flex',
            touchAction: kind === 'image' ? 'none' : 'auto',
          }}
          onPointerDown={(event) => {
            if (kind !== 'image') return;
            event.currentTarget.setPointerCapture(event.pointerId);
            points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            gesture.current = null;
          }}
          onPointerMove={(event) => {
            if (!points.current.has(event.pointerId)) return;
            points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const [first, second] = [...points.current.values()];
            if (!first) return;
            const next = {
              x: second ? (first.x + second.x) / 2 : first.x,
              y: second ? (first.y + second.y) / 2 : first.y,
              distance: second ? Math.hypot(first.x - second.x, first.y - second.y) : 0,
            };
            const previous = gesture.current;
            if (previous) {
              if (next.distance > 0 && previous.distance > 0)
                changeZoom((currentZoom.current * next.distance) / previous.distance, next);
              event.currentTarget.scrollLeft += previous.x - next.x;
              event.currentTarget.scrollTop += previous.y - next.y;
            }
            gesture.current = next;
          }}
          onLostPointerCapture={(event) => {
            points.current.delete(event.pointerId);
            gesture.current = null;
          }}
          onPointerUp={(event) => {
            points.current.delete(event.pointerId);
            gesture.current = null;
          }}
          onPointerCancel={(event) => {
            points.current.delete(event.pointerId);
            gesture.current = null;
          }}
        >
          {kind === 'image' ? (
            <img
              src={url}
              alt={name}
              draggable={false}
              onError={onError}
              style={{
                width: `${zoom * 100}%`,
                height: `${zoom * 100}%`,
                maxWidth: 'none',
                objectFit: 'contain',
                flexShrink: 0,
                userSelect: 'none',
              }}
            />
          ) : (
            <video
              src={url}
              controls
              preload="metadata"
              onError={onError}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          )}
        </div>
        <XStack padding={12} gap={8} alignItems="center" justifyContent="center" flexWrap="wrap" flexShrink={0}>
          {kind === 'image' && (
            <>
              <Button
                intent="outline"
                aria-label={zoomOutLabel}
                disabled={zoom <= 1}
                onPress={() => changeZoom(currentZoom.current - 0.5)}
              >
                −
              </Button>
              <Text>{Math.round(zoom * 100)}%</Text>
              <Button
                intent="outline"
                aria-label={zoomInLabel}
                disabled={zoom >= 4}
                onPress={() => changeZoom(currentZoom.current + 0.5)}
              >
                +
              </Button>
            </>
          )}
          <a href={url} download={name}>
            <Text color="$operationsAccentThemed">{downloadLabel}</Text>
          </a>
        </XStack>
      </YStack>
    </dialog>
  );
}
