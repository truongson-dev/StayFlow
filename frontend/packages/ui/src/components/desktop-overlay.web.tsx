import { DesktopAppearanceContext, OverlayControlContext } from '../presentation-context';
import styles from './desktop-overlay.module.css';
import { createPortal } from 'react-dom';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { YStack, XStack } from 'tamagui';
import { Button, type ButtonProps } from './button';
import { restoreFocus } from '../lib/focus-modality';
import { Text } from './typography';
import { useUiText } from '../i18n/use-ui-text';
import { X } from '../icons';
/**
 * Drawer widths: `form` for an edit form of stacked fields, `detail` for a read-only record whose main table (a
 * booking's rooms, a guest's stays) must fit without sideways scrolling, the width of the OPERA Cloud and Mews
 * detail panels (about 640–720 px) at 1280–1440 px; `wide` for a record laid out in side-by-side panels. Never wider
 * than the viewport.
 */
/** Compact records use the middle width; table-heavy details retain their wider canvas. */
export const DRAWER_WIDTHS = { form: 480, record: 560, detail: 720, wide: 960 } as const;
export type DrawerSize = keyof typeof DRAWER_WIDTHS;
const DIALOG_WIDTH = 560;
/** A dialog that is itself a working surface, such as two side-by-side money accounts. */
const WIDE_DIALOG_WIDTH = 1120;

const OverlayActionsContext = createContext<HTMLDivElement | null>(null);

/** A nested workflow owns its primary action while the overlay owns its fixed footer. */
export function DesktopOverlayActions({ children }: { children: ReactNode }) {
  const host = useContext(OverlayActionsContext);
  return host ? createPortal(children, host) : null;
}

const OverlayCloseContext = createContext<((close?: () => void) => void) | null>(null);

/** A form's Cancel/Close action takes the same guarded path as X and Escape. Saves call their own success callback. */
export function DesktopOverlayClose({ onPress, ...props }: ButtonProps) {
  const requestClose = useContext(OverlayCloseContext);
  return (
    <Button
      {...props}
      onPress={(event) => {
        if (requestClose) requestClose(onPress ? () => onPress(event) : undefined);
        else onPress?.(event);
      }}
    />
  );
}

/**
 * Compare only the caller's editable values. Drafts live in component memory and disappear with the editor. A form
 * that saves while it stays open passes the values it saved as `saved`: they replace the opening values as the
 * baseline, so closing it right after a save does not ask to discard anything.
 */
export function useDraftChanges<Value>(value: Value, saved?: Value): boolean {
  const [initial] = useState(() => JSON.stringify(value));
  return JSON.stringify(value) !== (saved === undefined ? initial : JSON.stringify(saved));
}

/** Native browser top layer provides backdrop, focus containment and inert caller. No positioned canvas layout. */
export function DesktopOverlay({
  appearance,
  title,
  label,
  eyebrow,
  subtitle,
  titleAside,
  headerActions,
  headerContent,
  children,
  footer,
  primaryAction,
  onClose,
  mode = 'drawer',
  size = 'form',
  showClose = false,
  contentGap = 18,
  workflow = false,
  wide = false,
  dialogWidth,
  bleed = false,
  isDirty = false,
  closeDisabled = false,
  dismissOnBackdrop = mode === 'drawer',
}: {
  appearance?: 'default' | 'comfortable';
  title: string;
  /** Optional accessible name when the visual heading is a short record code. */
  label?: string;
  eyebrow?: string;
  subtitle?: string;
  /** A short state, such as a status pill, that reads with the title on its line. */
  titleAside?: ReactNode;
  headerActions?: ReactNode;
  /** Record metadata and compact actions, outside the scrolling body. */
  headerContent?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Final action follows any composed workflow actions in both visual and keyboard order. */
  primaryAction?: ReactNode;
  onClose: () => void;
  mode?: 'drawer' | 'dialog';
  /** Drawer width (`DRAWER_WIDTHS`); a dialog keeps its own. */
  size?: DrawerSize;
  showClose?: boolean;
  contentGap?: number;
  /** Narrow, stable step-by-step canvas with equal-width pinned actions. */
  workflow?: boolean;
  /** A dialog holding a working surface instead of one focused question; never wider than the viewport. */
  wide?: boolean;
  /** A dialog between the default and `wide` widths, in px (e.g. two cards side by side); never wider than the viewport. */
  dialogWidth?: number;
  /** The body runs edge to edge with no padding; the content owns its own insets (e.g. to pin a header to the top). */
  bleed?: boolean;
  /** Caller-owned dirty state. Explicit dismissal asks before throwing away an edited draft. */
  isDirty?: boolean;
  /** Keep the editor mounted while its mutation is pending. */
  closeDisabled?: boolean;
  /** Backdrop presses use the same dirty/pending guard as X. Enabled by default for drawers. */
  dismissOnBackdrop?: boolean;
}) {
  const t = useUiText();
  const inherited = useContext(DesktopAppearanceContext);
  const comfortable = (appearance ?? inherited) === 'comfortable';
  const record = !!eyebrow || !!headerContent;
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [actionsHost, setActionsHost] = useState<HTMLDivElement | null>(null);
  const [discard, setDiscard] = useState(false);
  const pendingClose = useRef<(() => void) | null>(null);
  const backdropPress = useRef(false);
  const requestClose = (close = onClose) => {
    if (closeDisabled) return;
    if (isDirty) {
      pendingClose.current = close;
      setDiscard(true);
    } else close();
  };
  const isBackdrop = (event: {
    target: EventTarget;
    currentTarget: HTMLDialogElement;
    clientX: number;
    clientY: number;
  }) => {
    const box = event.currentTarget.getBoundingClientRect();
    return (
      event.target === event.currentTarget &&
      (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
    );
  };
  useEffect(() => {
    const d = ref.current!;
    const prev = d.ownerDocument.activeElement as HTMLElement | null;
    d.showModal();
    // The top layer stacks by open order and a nested overlay's effect ran first: it stays above the one holding it.
    d.querySelectorAll('dialog[open]').forEach((nested) => {
      if (!(nested instanceof HTMLDialogElement)) return;
      nested.close();
      nested.showModal();
    });
    d.querySelector<HTMLElement>(
      '[data-overlay-body] input:not([disabled]), [data-overlay-body] textarea:not([disabled]), [data-overlay-body] [role="combobox"]:not([disabled])',
    )?.focus();
    return () => {
      d.close();
      if (prev?.isConnected) restoreFocus(prev);
    };
  }, []);
  return (
    <>
      <style>{`dialog[data-desktop-overlay]::backdrop{background:rgba(15,23,42,.24)}`}</style>
      <dialog
        className={
          [comfortable && styles.comfortable, record && styles.record, workflow && styles.workflow]
            .filter(Boolean)
            .join(' ') || undefined
        }
        data-mode={mode}
        data-record={record || undefined}
        data-desktop-overlay
        ref={ref}
        aria-labelledby={label ? undefined : id}
        aria-label={label}
        onCancel={(e) => {
          if (e.target !== e.currentTarget) return;
          e.stopPropagation();
          e.preventDefault();
          requestClose();
        }}
        onPointerDown={(e) => {
          backdropPress.current = isBackdrop(e);
        }}
        onClick={(e) => {
          if (dismissOnBackdrop && backdropPress.current && isBackdrop(e)) requestClose();
          backdropPress.current = false;
        }}
        style={{
          padding: 0,
          border: 0,
          margin: mode === 'drawer' ? '0 0 0 auto' : 'auto',
          width:
            mode === 'drawer'
              ? DRAWER_WIDTHS[size]
              : workflow
                ? 480
                : (dialogWidth ?? (wide ? WIDE_DIALOG_WIDTH : DIALOG_WIDTH)),
          maxWidth: mode === 'dialog' ? 'calc(100vw - 32px)' : '100vw',
          height: mode === 'drawer' ? '100dvh' : workflow ? 'min(760px, calc(100dvh - 32px))' : 'fit-content',
          maxHeight: mode === 'dialog' ? 'calc(100dvh - 32px)' : '100dvh',
          overflow: 'hidden',
          borderRadius: mode === 'drawer' ? 0 : 12,
          boxShadow: comfortable
            ? '-16px 0 48px color-mix(in srgb, var(--color) 22%, transparent)'
            : '0 12px 40px rgba(15,23,42,.18)',
        }}
      >
        <OverlayCloseContext.Provider value={requestClose}>
          <OverlayActionsContext.Provider value={actionsHost}>
            <YStack
              backgroundColor="$background"
              height={mode === 'drawer' || workflow ? '100%' : undefined}
              maxHeight={mode === 'dialog' ? 'calc(100dvh - 32px)' : '100dvh'}
              minHeight={0}
            >
              <YStack
                data-overlay-header
                flexShrink={0}
                padding={24}
                paddingTop={record ? 24 : comfortable ? 16 : 24}
                paddingHorizontal={record ? 32 : comfortable ? 28 : 24}
                paddingRight={record ? 32 : comfortable && showClose ? 16 : comfortable ? 28 : 24}
                paddingBottom={record ? 16 : comfortable ? 16 : mode === 'drawer' ? 20 : 28}
                borderBottomWidth={comfortable || record ? 1 : 0}
                borderColor="$desktopDivider"
                gap={14}
              >
                <XStack alignItems="center" gap={16}>
                  <YStack flex={1} minWidth={0} gap={4}>
                    {eyebrow && (
                      <Text
                        fontSize={12}
                        lineHeight={18}
                        color="$actionMutedThemed"
                        fontWeight="600"
                        textTransform="uppercase"
                      >
                        {eyebrow}
                      </Text>
                    )}
                    <XStack alignItems="center" gap={12} flexWrap="wrap">
                      <Text id={id} fontSize={record ? 26 : 18} lineHeight={record ? 32 : 24} fontWeight="600">
                        {title}
                      </Text>
                      {titleAside}
                    </XStack>
                    {subtitle && (
                      <Text muted fontSize={13} lineHeight={20}>
                        {subtitle}
                      </Text>
                    )}
                  </YStack>
                  {headerActions}
                  {showClose && (
                    <Button
                      intent="ghost"
                      iconOnly
                      disabled={closeDisabled}
                      aria-label={t('Đóng')}
                      marginRight={record ? -12 : undefined}
                      onPress={() => requestClose()}
                    >
                      <X size={record ? 20 : 18} color="$actionTextThemed" />
                    </Button>
                  )}
                </XStack>
                {headerContent}
              </YStack>
              <YStack
                data-overlay-body
                flexShrink={1}
                minHeight={0}
                minWidth={0}
                paddingHorizontal={bleed ? 0 : record ? 32 : comfortable ? 28 : 24}
                paddingTop={bleed ? 0 : record ? 18 : comfortable ? 24 : 0}
                paddingBottom={bleed ? 0 : comfortable ? 24 : mode === 'drawer' ? 24 : 0}
                gap={mode === 'drawer' ? contentGap : 8}
                flex={mode === 'drawer' || workflow ? 1 : undefined}
                overflow="scroll"
                style={{
                  overflowX: 'hidden',
                  overflowY: 'auto',
                  overscrollBehavior: 'contain',
                  scrollbarGutter: size === 'form' ? 'stable' : 'auto',
                }}
              >
                <OverlayControlContext.Provider value={comfortable}>
                  <YStack gap={contentGap} flexShrink={0} minWidth={0} maxWidth="100%">
                    {children}
                  </YStack>
                </OverlayControlContext.Provider>
              </YStack>
              {(footer || primaryAction) && (
                <XStack
                  data-overlay-footer
                  flexShrink={0}
                  padding={comfortable ? 16 : mode === 'drawer' ? 16 : 24}
                  paddingHorizontal={comfortable ? 28 : mode === 'drawer' ? 16 : 24}
                  backgroundColor={comfortable ? '$desktopSurfaceSubtle' : undefined}
                  gap={12}
                  justifyContent="flex-end"
                  flexWrap="wrap"
                  minWidth={0}
                  borderTopWidth={1}
                  borderColor="$borderColor"
                >
                  {footer}
                  <div ref={setActionsHost} className={styles.workflowActions} />
                  {primaryAction}
                </XStack>
              )}
            </YStack>
          </OverlayActionsContext.Provider>
        </OverlayCloseContext.Provider>
      </dialog>
      {discard && (
        <DesktopOverlay
          appearance={appearance}
          mode="dialog"
          title={t('Bỏ thông tin chưa lưu và đóng?')}
          onClose={() => setDiscard(false)}
          footer={
            <>
              <Button intent="outline" onPress={() => setDiscard(false)}>
                {t('Tiếp tục chỉnh sửa')}
              </Button>
              <Button
                intent="danger"
                disabled={closeDisabled}
                onPress={() => {
                  if (closeDisabled) return;
                  setDiscard(false);
                  const close = pendingClose.current;
                  pendingClose.current = null;
                  close?.();
                }}
              >
                {t('Bỏ bản nháp')}
              </Button>
            </>
          }
        >
          <Text muted>{t('Thông tin đã nhập trong biểu mẫu sẽ không được lưu.')}</Text>
        </DesktopOverlay>
      )}
    </>
  );
}
