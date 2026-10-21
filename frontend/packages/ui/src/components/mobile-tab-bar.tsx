import { useEffect, useId, useRef, type ComponentRef, type ComponentType } from 'react';
import { Button as TamaguiButton, XStack, styled } from 'tamagui';
import { Text } from './typography';
import { insetFocus } from './interaction-feedback';
import type { IconProps } from '../icons';

const Tab = styled(TamaguiButton, {
  name: 'UIMobileNavigationTab',
  unstyled: true,
  flex: 1,
  minWidth: 0,
  minHeight: 64,
  borderWidth: 0,
  backgroundColor: 'transparent',
  alignItems: 'center',
  justifyContent: 'center',
  flexDirection: 'column',
  gap: 4,
  paddingVertical: 8,
  paddingHorizontal: 12,
  focusVisibleStyle: insetFocus,
  hoverStyle: { backgroundColor: '$subtle' },
  pressStyle: { opacity: 0.75 },
  disabledStyle: { opacity: 0.5 },
});
/** Persistent destinations, not an expanding action sheet. The caller owns the retained panels. */
export function MobileTabBar<T extends string>({
  label,
  value,
  options,
  disabled,
  onValueChange,
}: {
  label: string;
  value: T;
  disabled?: boolean;
  options: readonly {
    value: T;
    label: string;
    icon: ComponentType<IconProps>;
    count?: number;
    id?: string;
    panelId?: string;
  }[];
  onValueChange: (value: T) => void;
}) {
  const prefix = useId();
  const bar = useRef<ComponentRef<typeof XStack>>(null);
  useEffect(() => {
    const root = bar.current as unknown as {
      querySelectorAll?: (selector: string) => ArrayLike<{ setAttribute(name: string, value: string): void }>;
    };
    const tabs = root?.querySelectorAll?.('[role="tab"]');
    if (tabs)
      Array.from(tabs).forEach((tab, index) =>
        tab.setAttribute('tabindex', options[index]?.value === value ? '0' : '-1'),
      );
  }, [options, value]);
  return (
    <XStack
      ref={bar}
      role="tablist"
      aria-label={label}
      flexShrink={0}
      borderTopWidth={1}
      borderColor="$borderColor"
      backgroundColor="$background"
    >
      {options.map(({ value: destination, label: title, icon: Icon, count, id, panelId }, index) => {
        const active = value === destination;
        return (
          <Tab
            key={destination}
            id={id ?? `${prefix}-tab-${index}`}
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            onPress={() => onValueChange(destination)}
            onKeyDown={(event) => {
              const keyboard = event.nativeEvent as { key?: string; shiftKey?: boolean };
              const key = keyboard.key;
              type FocusElement = {
                focus(): void;
                setAttribute(name: string, value: string): void;
                getClientRects(): ArrayLike<unknown>;
                querySelectorAll(selector: string): ArrayLike<FocusElement>;
              };
              const browser = globalThis as unknown as {
                document?: { getElementById(id: string): FocusElement | null };
              };
              if (key === 'Tab' && !keyboard.shiftKey && panelId) {
                const panel = browser.document?.getElementById(panelId);
                if (!panel) return;
                event.preventDefault();
                const controls = panel.querySelectorAll(
                  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
                );
                const first = Array.from(controls).find((control) => control.getClientRects().length > 0);
                if (first) first.focus();
                else {
                  panel.setAttribute('tabindex', '-1');
                  panel.focus();
                }
                return;
              }
              if (!key || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
              event.preventDefault();
              const target =
                key === 'Home'
                  ? 0
                  : key === 'End'
                    ? options.length - 1
                    : (index + (key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
              const next = options[target]!;
              onValueChange(next.value);
              browser.document?.getElementById(next.id ?? `${prefix}-tab-${target}`)?.focus();
            }}
          >
            <XStack
              minWidth={64}
              paddingHorizontal="$md"
              paddingVertical="$xs"
              borderRadius="$circle"
              alignItems="center"
              justifyContent="center"
              gap="$xs"
              backgroundColor={active ? '$subtle' : 'transparent'}
            >
              <Icon size={22} color={active ? '$actionTextThemed' : '$muted'} />
              {count !== undefined && count > 0 && (
                <Text variant="caption" color={active ? '$actionTextThemed' : '$muted'} fontWeight="600">
                  {count}
                </Text>
              )}
            </XStack>
            <Text variant="caption" fontWeight={active ? '600' : '500'} color={active ? '$actionTextThemed' : '$muted'}>
              {title}
            </Text>
          </Tab>
        );
      })}
    </XStack>
  );
}
