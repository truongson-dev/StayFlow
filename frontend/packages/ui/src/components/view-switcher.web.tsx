import type { ComponentType, CSSProperties } from 'react';
import { Tooltip } from 'tamagui';
import { Text } from './typography';
import type { IconProps } from '../icons';
import styles from './view-switcher.module.css';
import { useControlGeometry } from './control-density';

/** Presentation only; callers own routing, draft guards and persisted selection. */
export function ViewSwitcher<T extends string>({
  label,
  value,
  options,
  disabled = false,
  onValueChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; icon?: ComponentType<IconProps> }[];
  disabled?: boolean;
  onValueChange: (value: T) => void;
}) {
  const { density, height } = useControlGeometry();
  const iconOnly = options.every((option) => option.icon);
  return (
    <div
      className={styles.switcher}
      data-icon-only={iconOnly || undefined}
      data-density={density}
      style={height ? ({ '--view-switcher-size': `${height}px` } as CSSProperties) : undefined}
      role="group"
      aria-label={label}
    >
      {options.map((option) => {
        const button = (
          <button
            key={option.value}
            type="button"
            aria-label={option.label}
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => {
              if (option.value !== value) onValueChange(option.value);
            }}
          >
            {iconOnly && option.icon ? (
              <span aria-hidden="true">
                <option.icon size={18} color={value === option.value ? '$primaryForeground' : '$muted'} />
              </span>
            ) : (
              option.label
            )}
          </button>
        );
        return iconOnly ? (
          <Tooltip
            focus={{ enabled: true, visibleOnly: true }}
            key={option.value}
            placement="bottom"
            delay={{ open: 250, close: 0 }}
            offset={8}
          >
            <Tooltip.Trigger asChild aria-expanded={undefined}>
              {button}
            </Tooltip.Trigger>
            <Tooltip.Content
              paddingHorizontal={10}
              paddingVertical={6}
              borderRadius={8}
              backgroundColor="$color"
              borderWidth={0}
            >
              <Text fontSize={12} color="$background">
                {option.label}
              </Text>
            </Tooltip.Content>
          </Tooltip>
        ) : (
          button
        );
      })}
    </div>
  );
}
