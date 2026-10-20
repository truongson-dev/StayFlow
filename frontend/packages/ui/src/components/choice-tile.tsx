import { Children, useId, type ComponentType, type ReactNode } from 'react';
import { XStack, YStack, type YStackProps } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import type { IconProps } from '../icons';

export interface ChoiceTileProps {
  icon: ComponentType<IconProps>;
  title: string;
  /** Supporting lines; the tile is described by them for assistive technology. */
  description?: string;
  /** The tile stays, disabled; the caller states the reason elsewhere. */
  disabled?: boolean;
  /** DOM id, for a caller that moves focus to the first tile. */
  id?: string;
  onPress: () => void;
}

/**
 * One large bordered choice: an icon over a bold title and a muted description. It fills an equal share of its row,
 * so callers lay tiles out with `ChoiceTileGroup` and own only the copy and the action.
 */
export function ChoiceTile({ icon: Icon, title, description, disabled, id, onPress }: ChoiceTileProps) {
  const descriptionId = useId();
  return (
    <Button
      id={id}
      type="button"
      flex={1}
      flexBasis={0}
      minWidth={0}
      height="auto"
      padding="$md"
      intent="outline"
      aria-label={title}
      aria-describedby={description ? descriptionId : undefined}
      disabled={disabled}
      onPress={onPress}
    >
      <YStack flex={1} minWidth={0} alignSelf="flex-start" alignItems="center" gap={8}>
        <Icon size={36} color="$primary" />
        <Text fontWeight="700" textAlign="center">
          {title}
        </Text>
        {description && (
          <Text
            id={descriptionId}
            muted
            fontSize={12}
            lineHeight={16}
            textAlign="center"
            style={{ overflowWrap: 'anywhere' }}
          >
            {description}
          </Text>
        )}
      </YStack>
    </Button>
  );
}

/**
 * Tiles in equal columns. Each tile sits in a row-direction cell that owns the column width and stretches the tile to
 * the row height, so tiles of different padding or content still share the row evenly, and an unfinished last row keeps
 * the column width with an empty, hidden cell.
 */
export function ChoiceTileGroup({
  label,
  columns = 2,
  role = 'group',
  children,
  ...group
}: Omit<YStackProps, 'children' | 'role'> & {
  label: string;
  columns?: number;
  role?: 'group' | 'radiogroup';
  children: ReactNode;
}) {
  const tiles = Children.toArray(children);
  const rows = Array.from({ length: Math.ceil(tiles.length / columns) }, (_, index) =>
    tiles.slice(index * columns, index * columns + columns),
  );
  return (
    <YStack {...group} role={role} aria-label={label} gap="$md">
      {rows.map((row, index) => (
        <XStack key={index} gap="$md">
          {row.map((tile, position) => (
            <XStack key={position} flex={1} flexBasis={0} minWidth={0}>
              {tile}
            </XStack>
          ))}
          {Array.from({ length: columns - row.length }, (_, spare) => (
            <YStack key={`spare-${spare}`} flex={1} flexBasis={0} minWidth={0} aria-hidden data-choice-spare="" />
          ))}
        </XStack>
      ))}
    </YStack>
  );
}
