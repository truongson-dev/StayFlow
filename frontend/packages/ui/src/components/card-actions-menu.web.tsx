import { DesktopAppearanceContext } from '../presentation-context';
import styles from './card-actions-menu.module.css';
import { Fragment, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { YStack } from 'tamagui';
import { Text } from './typography';
import { CardActionsButton } from './card-actions-button';
import { Button } from './button';
import { useControlGeometry } from './control-density';
import { Check } from '../icons';
import { restoreFocus } from '../lib/focus-modality';

export interface CardMenuOption {
  label: string;
  destructive?: boolean;
  separatorBefore?: boolean;
  /** Marks a single-choice menu: the item renders as a checked `menuitemradio` with a check mark. */
  selected?: boolean;
  /** Language of the label, e.g. for a locale picker. */
  lang?: string;
  onSelect: () => void;
}

/** Native top-layer popover; card layout and menu items remain in flex flow. */
export function CardActionsMenu({
  label,
  options,
  trigger,
  header,
  width = 176,
  appearance,
}: {
  appearance?: 'default' | 'comfortable';
  label: string;
  options: readonly CardMenuOption[];
  header?: ReactNode;
  width?: number;
  trigger?: (props: { expanded: boolean; controls: string; onPress: () => void }) => ReactNode;
}) {
  const inherited = useContext(DesktopAppearanceContext);
  const comfortable = (appearance ?? inherited) === 'comfortable';
  const { height: controlHeight } = useControlGeometry();
  const id = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const dismiss = () => menu.current?.hidePopover();
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [open]);
  function close() {
    menu.current?.hidePopover();
  }
  function focusTrigger() {
    const button = anchor.current?.querySelector<HTMLButtonElement>('button');
    if (button) restoreFocus(button);
  }
  function toggle() {
    const popover = menu.current!;
    if (popover.matches(':popover-open')) {
      close();
      return;
    }
    popover.showPopover();
    const rect = anchor.current!.getBoundingClientRect();
    const height = popover.getBoundingClientRect().height;
    popover.style.left = `${Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))}px`;
    popover.style.top = `${Math.max(8, rect.bottom + height + 8 <= window.innerHeight ? rect.bottom + 4 : rect.top - height - 4)}px`;
  }
  return (
    <div ref={anchor} style={{ display: 'flex', flexShrink: 0 }}>
      {trigger ? (
        trigger({ expanded: open, controls: id, onPress: toggle })
      ) : (
        <CardActionsButton label={label} expanded={open} controls={id} onPress={toggle} />
      )}
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        onToggle={(event) => {
          const opened = event.newState === 'open';
          setOpen(opened);
          if (opened && !menu.current?.contains(document.activeElement))
            menu.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
          const current = items.indexOf(document.activeElement as HTMLButtonElement);
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? items.length - 1
                  : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
            items[next]?.focus({ preventScroll: true });
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
          }
          if (event.key === 'Escape' || event.key === 'Tab') {
            close();
            focusTrigger();
          }
        }}
        style={{
          position: 'fixed',
          margin: 0,
          padding: 0,
          border: 0,
          borderRadius: 10,
          width,
          maxWidth: 'calc(100vw - 16px)',
          background: 'transparent',
          overflow: 'visible',
        }}
      >
        <YStack
          className={comfortable ? styles.menu : undefined}
          padding={comfortable ? 5 : 4}
          gap={2}
          borderWidth={1}
          borderColor={comfortable ? '$desktopBorder' : '$operationsBorderThemed'}
          borderRadius={10}
          backgroundColor="$background"
          elevation={comfortable ? undefined : 4}
        >
          {header && (
            <YStack
              padding={12}
              paddingHorizontal={comfortable ? 11 : 12}
              paddingTop={comfortable ? 10 : 12}
              borderBottomWidth={1}
              borderColor="$borderColor"
              marginBottom={comfortable ? 5 : 4}
            >
              {header}
            </YStack>
          )}
          {options.map((option) => (
            <Fragment key={option.label}>
              {option.separatorBefore && (
                <YStack role="separator" height={1} backgroundColor="$desktopBorder" marginVertical={3} />
              )}
              <Button
                // React Native's Role union lacks the web-only `menuitemradio`; the DOM receives it unchanged.
                role={option.selected === undefined ? 'menuitem' : ('menuitemradio' as 'menuitem')}
                aria-checked={option.selected}
                intent="ghost"
                height={controlHeight ?? (comfortable ? 38 : 36)}
                minHeight={controlHeight ?? (comfortable ? 38 : 36)}
                paddingHorizontal={comfortable ? 10 : 12}
                borderRadius={comfortable ? 8 : 6}
                className={comfortable ? styles.item : undefined}
                hoverStyle={
                  comfortable
                    ? { opacity: 1, backgroundColor: option.destructive ? '$desktopDangerSurface' : '$subtle' }
                    : undefined
                }
                focusVisibleStyle={
                  comfortable
                    ? { outlineWidth: 0, backgroundColor: option.destructive ? '$desktopDangerSurface' : '$subtle' }
                    : undefined
                }
                pressStyle={comfortable ? { opacity: 1, backgroundColor: '$desktopChartSurface' } : undefined}
                fontSize={13}
                fontWeight="500"
                justifyContent="flex-start"
                {...(option.selected ? { backgroundColor: '$subtle' } : {})}
                color={
                  option.destructive ? '$desktopDestructiveAction' : option.selected ? '$actionTextThemed' : '$color'
                }
                onPress={() => {
                  close();
                  focusTrigger();
                  option.onSelect();
                }}
              >
                <Text
                  flex={option.selected === undefined ? undefined : 1}
                  fontSize={13}
                  fontWeight={option.selected ? '600' : '500'}
                  color={
                    option.destructive ? '$desktopDestructiveAction' : option.selected ? '$actionTextThemed' : '$color'
                  }
                >
                  {option.lang ? <span lang={option.lang}>{option.label}</span> : option.label}
                </Text>
                {option.selected && <Check size={14} color="$actionTextThemed" />}
              </Button>
            </Fragment>
          ))}
        </YStack>
      </div>
    </div>
  );
}
