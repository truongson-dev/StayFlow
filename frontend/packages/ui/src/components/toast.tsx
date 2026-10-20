'use client';

import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { Toast, ToastProvider, XStack, YStack, useWindowDimensions } from 'tamagui';
import { designTokens } from '../design-tokens';
import { CheckCircle, CircleAlert, Info, TriangleAlert, X } from '../icons';
import { Button } from './button';
import { Text } from './typography';
import { ToastViewport } from './toast-viewport';
import { useReducedMotion } from './use-reduced-motion';
import { useUiText } from '../i18n/use-ui-text';
import { useToastQueue, type ToastMessage } from './toast-queue';

export type { ToastMessage, ToastTone } from './toast-queue';
export type ToastPlacement = 'top' | 'top-right' | 'bottom-right';
const ToastContext = createContext<{ show: (message: ToastMessage) => void; dismiss: (id: string) => void } | null>(
  null,
);
// The tone lives in the icon badge only; the card itself stays neutral.
const tones = {
  error: { icon: CircleAlert, color: '$operationsDangerTextThemed', surface: '$operationsDangerSurfaceThemed' },
  success: { icon: CheckCircle, color: '$operationsSuccessTextThemed', surface: '$operationsSuccessSurfaceThemed' },
  warning: { icon: TriangleAlert, color: '$operationsWarningTextThemed', surface: '$operationsWarningSurfaceThemed' },
  info: { icon: Info, color: '$primary', surface: '$operationsInfoSurfaceThemed' },
} as const;

/** Presentation-only queue: apps own messages, business actions and request lifecycles. */
export function AppToasts({ children, placement = 'top-right' }: { children: ReactNode; placement?: ToastPlacement }) {
  const t = useUiText();
  const viewportName = useId();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  // Side toasts slide in from the right edge; a top toast drops in from above.
  const offscreen = placement === 'top' ? { opacity: 0, y: -16 } : { opacity: 0, x: 48 };
  const { entries, show, dismiss, answer } = useToastQueue();
  const controller = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={controller}>
      <ToastProvider label={t('Thông báo')} duration={6000} swipeDirection={placement === 'top' ? 'up' : 'right'}>
        {children}
        {entries.slice(-3).map((entry) => {
          const tone = tones[entry.tone ?? 'info'];
          const Icon = tone.icon;
          return (
            <Toast
              viewportName={viewportName}
              pointerEvents="auto"
              key={`${entry.id}-${entry.revision}`}
              open
              // A swipe away is as deliberate as the close button; a toast that merely times out is not an answer.
              onSwipeEnd={() => answer(entry)}
              onOpenChange={(open) => {
                if (!open) {
                  dismiss(entry.id);
                  entry.onDismiss?.();
                }
              }}
              duration={
                entry.duration ?? (entry.action ? Number.POSITIVE_INFINITY : entry.tone === 'error' ? 12000 : 6000)
              }
              type={entry.tone === 'error' ? 'foreground' : 'background'}
              transition={reduced ? null : 'medium'}
              enterStyle={reduced ? undefined : offscreen}
              opacity={1}
              x={0}
              y={0}
              backgroundColor="$background"
              borderColor="$borderColor"
              borderWidth={1}
              borderRadius={designTokens.radius.surface}
              padding="$md"
              width={Math.min(400, Math.max(0, width - 32))}
              maxWidth={400}
              gap="$sm"
              elevation={4}
            >
              <XStack gap="$sm" alignItems="flex-start" minWidth={0}>
                <YStack
                  width={28}
                  height={28}
                  flexShrink={0}
                  borderRadius={999}
                  alignItems="center"
                  justifyContent="center"
                  backgroundColor={tone.surface}
                >
                  <Icon size={16} color={tone.color} />
                </YStack>
                <Toast.Title
                  flex={1}
                  minWidth={0}
                  flexShrink={1}
                  paddingTop={3}
                  color="$color"
                  fontFamily="$body"
                  fontSize="$body"
                  lineHeight="$body"
                >
                  {entry.message}
                </Toast.Title>
                <Toast.Close asChild onPress={() => answer(entry)}>
                  <Button intent="ghost" iconOnly aria-label={t('Đóng')}>
                    <X size={16} color="$muted" />
                  </Button>
                </Toast.Close>
              </XStack>
              {entry.action && (
                <YStack alignItems="flex-start" paddingLeft={36}>
                  <Button
                    intent="outline"
                    onPress={() => {
                      answer(entry);
                      dismiss(entry.id);
                      entry.onDismiss?.();
                      entry.action?.onPress();
                    }}
                  >
                    {entry.action.label}
                  </Button>
                </YStack>
              )}
            </Toast>
          );
        })}
        <ToastViewport
          name={viewportName}
          placement={placement}
          label={t('Thông báo')}
          revision={entries.at(-1)?.revision ?? 0}
        />
      </ToastProvider>
    </ToastContext.Provider>
  );
}

export function useAppToast() {
  const controller = useContext(ToastContext);
  if (!controller) throw new Error('UIProvider must wrap toast consumers');
  return controller;
}

/**
 * The toast's text as the children read: adjacent text keeps its own spacing, so `{label}: {error}` reads
 * "Mục đích lưu trú: Vui lòng chọn một mục." with no space before the colon (R7-console-07); separate elements are
 * kept apart by a space.
 */
export function toastText(children: ReactNode): string {
  const parts = Children.toArray(children).flatMap((child) => {
    if (typeof child === 'string' || typeof child === 'number') return [{ text: String(child), element: false }];
    if (isValidElement<{ children?: ReactNode }>(child))
      return [{ text: toastText(child.props.children), element: true }];
    return [];
  });
  return parts
    .map((part, index) => (index > 0 && (part.element || parts[index - 1]!.element) ? ` ${part.text}` : part.text))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Declarative request feedback, without adding a block to the page's layout. */
export function ToastNotice({
  children,
  tone = 'error',
  action,
  id,
  duration,
  onDismiss,
  eventKey,
}: Omit<ToastMessage, 'message' | 'event'> & { children: ReactNode; eventKey?: unknown }) {
  const controller = useContext(ToastContext);
  const show = controller?.show;
  const dismiss = controller?.dismiss;
  const message = toastText(children);
  const owner = useId();
  const last = useRef<{ key: string; event: unknown } | null>(null);
  const options = useRef({ action, duration, onDismiss });
  options.current = { action, duration, onDismiss };
  useEffect(() => {
    const key = `${id ?? ''}:${tone}:${message}`;
    if (!message) {
      last.current = null;
      return;
    }
    if (last.current?.key === key && last.current.event === eventKey) return;
    last.current = { key, event: eventKey };
    show?.({ message, tone, id: id ?? owner, event: eventKey, ...options.current });
  }, [show, message, tone, id, owner, eventKey]);
  const transient = tone === 'error' || Boolean(action);
  useEffect(
    () => () => {
      if (transient) dismiss?.(id ?? owner);
      last.current = null;
    },
    [dismiss, id, owner, transient],
  );
  // UI fixtures without a provider still expose feedback accessibly.
  return show ? null : <Text role={tone === 'error' ? 'alert' : 'status'}>{children}</Text>;
}
