import { useContext, useId, useState, type ReactNode } from 'react';
import { XStack, YStack } from 'tamagui';
import { ChevronDown, ChevronRight, X } from '../icons';
import { Button } from './button';
import { InteractionRow } from './interaction-row';
import { Text } from './typography';
import { FilterLabelsContext } from '../presentation-context';

/** Shared selectors opt into captions within a filter modal; ordinary forms keep their own labels. */
export function FilterControlLabel({ label, children }: { label?: string; children: ReactNode }) {
  const labelled = useContext(FilterLabelsContext);
  return labelled && label ? (
    <YStack gap={6} minWidth={0}>
      <Text variant="caption" muted>
        {label}
      </Text>
      {children}
    </YStack>
  ) : (
    children
  );
}

/** Compact summary with explicit expansion; selection meaning belongs to the caller. */
export function FilterField({
  label,
  summary,
  hint,
  children,
}: {
  label: string;
  summary: string;
  hint?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <YStack gap={8}>
      <InteractionRow
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onPress={() => setOpen(!open)}
        borderColor="$borderColor"
      >
        <YStack flex={1} minWidth={0} gap={4}>
          <Text fontSize={12} muted textAlign="left">
            {label}
          </Text>
          <Text fontSize={14} textAlign="left">
            {summary}
          </Text>
        </YStack>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </InteractionRow>
      {open && (
        <YStack id={id} gap={8} paddingHorizontal={4}>
          {hint && (
            <Text fontSize={12} muted>
              {hint}
            </Text>
          )}
          {children}
        </YStack>
      )}
    </YStack>
  );
}

/** One removable chip per active field, so removing a filter never clears unrelated fields. */
export function ActiveFilters({
  label,
  items,
  resetLabel,
  onReset,
}: {
  label: string;
  items: readonly { key: string; label: string; removeLabel: string; onRemove(): void }[];
  resetLabel: string;
  onReset(): void;
}) {
  if (!items.length) return null;
  return (
    <XStack role="group" aria-label={label} width="100%" minWidth={0} gap={6} flexWrap="wrap">
      {items.map((item) => (
        <Button
          key={item.key}
          intent="secondary"
          height="auto"
          minHeight={32}
          paddingHorizontal={8}
          paddingVertical={6}
          aria-label={item.removeLabel}
          onPress={item.onRemove}
        >
          <Text flexShrink={1} fontSize={12}>
            {item.label}
          </Text>
          <X size={12} />
        </Button>
      ))}
      <Button intent="ghost" height="auto" minHeight={32} paddingHorizontal={8} onPress={onReset}>
        {resetLabel}
      </Button>
    </XStack>
  );
}
