import { ArrowLeft, X } from '../icons';
import { Children, createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTheme, XStack, YStack } from 'tamagui';
import { Button } from './button';
import { restoreFocus } from '../lib/focus-modality';
import { Text } from './typography';
import styles from './option-dialog.module.css';

const DialogActionsHost = createContext<HTMLDivElement | null | undefined>(undefined);

/** The title takes focus when a dialog opens so readers start there; nobody operates it, so it draws no focus ring. */
const FOCUS_TARGET = { outline: 'none' } as const;

/** Keep page-owned actions in the nearest dialog footer without moving their state out of the page. */
export function ContentDialogActions({ children }: { children: ReactNode }) {
  const host = useContext(DialogActionsHost);
  if (Children.toArray(children).length === 0) return null;
  if (host === undefined) return <YStack gap={12}>{children}</YStack>;
  if (!host) return null;
  return createPortal(<YStack gap={12}>{children}</YStack>, host);
}

export interface DialogOption {
  value: string;
  label: string;
  disabled?: boolean;
}
/** Browser top layer owns modal placement/inertness; content remains in flex flow. */
export function ContentDialog({
  title,
  titleLeading,
  closeLabel,
  onClose,
  children,
  closePlacement = 'footer',
  initialFocusId,
  fixedHeader = true,
  footer,
  closeDisabled = false,
  dismissOnOutsidePress = true,
  maxWidth = 400,
  placement = 'center',
  onBack,
  hero,
}: {
  title: string;
  /** Optional status or identity mark beside the accessible dialog heading. */
  titleLeading?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  /** `none` leaves dismissal to the caller's own footer actions: no X and no extra close button. */
  closePlacement?: 'header' | 'footer' | 'none';
  initialFocusId?: string;
  fixedHeader?: boolean;
  /** Persistent actions outside the scrolling body. */
  footer?: ReactNode;
  /** A committed operation is pending; keep dismissal controls visibly disabled. */
  closeDisabled?: boolean;
  /** Draft editors can require an explicit dismissal without changing Escape handling. */
  dismissOnOutsidePress?: boolean;
  /** Room for existing multi-step operational forms without changing compact defaults. */
  maxWidth?: number;
  /** `sheet` docks to the bottom edge on narrow screens, where a centered card leaves too little room; wide screens still center it. */
  placement?: 'center' | 'sheet';
  onBack?: { label: string; onPress(): void };
  /**
   * Centred layout: the close control sits alone at the top right, then `hero` (a figure such as a countdown ring)
   * and the centred title lead the body. Without it the title shares the first row with the close control.
   */
  hero?: ReactNode;
}) {
  const theme = useTheme();
  const ref = useRef<HTMLDialogElement>(null);
  const [actionsHost, setActionsHost] = useState<HTMLDivElement | null>(null);
  const titleId = useId();
  const heroBlock = hero && (
    <YStack alignItems="center" gap={16} flexShrink={0}>
      {hero}
      <Text id={titleId} tabIndex={-1} style={FOCUS_TARGET} variant="hero" textAlign="center">
        {title}
      </Text>
    </YStack>
  );
  useEffect(() => {
    const dialog = ref.current!;
    const previous = dialog.ownerDocument.activeElement as HTMLElement | null;
    dialog.showModal();
    // Keep long read-only lists at their heading instead of focusing the footer.
    dialog.ownerDocument.getElementById(initialFocusId ?? titleId)?.focus({ preventScroll: true });
    dialog.scrollTop = 0;
    return () => {
      dialog.close();
      if (previous?.isConnected) restoreFocus(previous);
    };
  }, [titleId, initialFocusId]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={placement === 'sheet' ? styles.sheet : undefined}
      aria-busy={closeDisabled}
      onCancel={(event) => {
        event.preventDefault();
        if (!closeDisabled) onClose();
      }}
      onClick={(event) => {
        if (dismissOnOutsidePress && !closeDisabled && event.target === event.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        insetInlineStart: 0,
        insetInlineEnd: 'var(--di-dialog-inline-end, 0px)',
        color: theme.color.val,
        backgroundColor: theme.background.val,
        margin: 'var(--di-dialog-margin, auto)',
        padding: 0,
        border: 0,
        borderRadius: 'var(--di-dialog-radius, 12px)',
        width: 'var(--di-dialog-width, calc(100vw - var(--di-dialog-inline-end, 0px) - 32px))',
        maxWidth: `var(--di-dialog-max-width, ${maxWidth}px)`,
        maxHeight: 'calc(100dvh - 32px)',
        overflow: fixedHeader ? 'hidden' : 'auto',
      }}
    >
      <YStack
        padding={16}
        gap={12}
        backgroundColor="$background"
        style={fixedHeader ? { maxHeight: 'calc(100dvh - 32px)', boxSizing: 'border-box' } : undefined}
      >
        {(!hero || onBack || closePlacement === 'header') && (
          <XStack gap={8} alignItems="center" flexShrink={0}>
            {onBack && (
              <Button
                intent="ghost"
                iconOnly
                aria-label={onBack.label}
                disabled={closeDisabled}
                onPress={onBack.onPress}
              >
                <ArrowLeft size={18} />
              </Button>
            )}
            {!hero && titleLeading}
            {hero ? (
              <YStack flex={1} minWidth={0} />
            ) : (
              <Text
                flex={1}
                minWidth={0}
                id={titleId}
                tabIndex={-1}
                style={FOCUS_TARGET}
                fontSize={18}
                fontWeight="700"
              >
                {title}
              </Text>
            )}
            {closePlacement === 'header' && (
              <Button intent="ghost" iconOnly aria-label={closeLabel} disabled={closeDisabled} onPress={onClose}>
                <X size={18} color="$actionTextThemed" />
              </Button>
            )}
          </XStack>
        )}
        <DialogActionsHost.Provider value={actionsHost}>
          {fixedHeader ? (
            <YStack
              minHeight={0}
              flexShrink={1}
              gap={12}
              data-dialog-body=""
              style={{
                overflowY: 'auto',
                // The centred layout keeps both gutters so its middle stays the dialog's middle.
                scrollbarGutter: hero ? 'stable both-edges' : 'stable',
                paddingInlineEnd: hero ? 0 : 12,
                overscrollBehavior: 'contain',
              }}
            >
              {heroBlock}
              {children}
            </YStack>
          ) : (
            <>
              {heroBlock}
              {children}
            </>
          )}
        </DialogActionsHost.Provider>
        <div
          ref={setActionsHost}
          data-dialog-actions=""
          className={hero ? `${styles.actions} ${styles.plainActions}` : styles.actions}
        />
        {footer && <YStack flexShrink={0}>{footer}</YStack>}
        {closePlacement === 'footer' && (
          <Button intent="outline" disabled={closeDisabled} onPress={onClose}>
            {closeLabel}
          </Button>
        )}
      </YStack>
    </dialog>
  );
}

/** Choice dialogs share the same frame as read-only content dialogs. */
export function OptionDialog({
  title,
  value,
  options,
  closeLabel,
  onSelect,
  onClose,
  children,
}: {
  title: string;
  value: string;
  options: readonly DialogOption[];
  closeLabel: string;
  onSelect: (value: string) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <ContentDialog title={title} closeLabel={closeLabel} onClose={onClose}>
      <YStack gap={4} role="group" aria-label={title}>
        {options.map((option) => (
          <Button
            key={option.value}
            minHeight={48}
            height="auto"
            justifyContent="space-between"
            intent={value === option.value ? 'secondary' : 'ghost'}
            aria-pressed={value === option.value}
            disabled={option.disabled}
            onPress={() => onSelect(option.value)}
          >
            <Text flex={1} textAlign="left">
              {option.label}
            </Text>
            {value === option.value && <Text aria-hidden={true}>✓</Text>}
          </Button>
        ))}
      </YStack>
      {children}
    </ContentDialog>
  );
}

/** Draft state lives in the caller; X discards, Reset changes the draft, Apply commits it. */
export function FilterDialog({
  title,
  closeLabel,
  resetLabel,
  applyLabel,
  onClose,
  onReset,
  onApply,
  children,
  applyDisabled,
}: {
  title: string;
  closeLabel: string;
  resetLabel: string;
  applyLabel: string;
  onClose(): void;
  onReset(): void;
  onApply(): void;
  children: ReactNode;
  applyDisabled?: boolean;
}) {
  return (
    <ContentDialog
      title={title}
      closeLabel={closeLabel}
      onClose={onClose}
      closePlacement="header"
      fixedHeader
      footer={
        <XStack
          gap={12}
          paddingTop={12}
          borderTopWidth={1}
          borderColor="$operationsCardBorderThemed"
          justifyContent="space-between"
        >
          <Button intent="ghost" onPress={onReset}>
            {resetLabel}
          </Button>
          <Button disabled={applyDisabled} onPress={onApply}>
            {applyLabel}
          </Button>
        </XStack>
      }
    >
      {children}
    </ContentDialog>
  );
}
