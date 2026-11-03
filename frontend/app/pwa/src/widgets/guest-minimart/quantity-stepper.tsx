import { Button, Minus, Plus, Text, XStack } from '@di/ui';
import { useGuestText } from '@/shared/lib';

/** Add one item, or step its quantity within the current selection or cart. */
export function QuantityStepper({
  name,
  qty,
  canAdd,
  disabled,
  onChange,
  addLabel,
  compact = false,
}: {
  name: string;
  qty: number;
  canAdd: boolean;
  disabled?: boolean;
  onChange: (delta: number) => void;
  addLabel?: string;
  compact?: boolean;
}) {
  const { t } = useGuestText();
  if (!qty)
    return (
      <Button
        intent={compact ? 'ghost' : 'secondary'}
        icon={canAdd ? Plus : undefined}
        width={compact ? undefined : '100%'}
        alignSelf={compact ? 'center' : undefined}
        compactAction={compact}
        paddingHorizontal="$sm"
        disabled={disabled || !canAdd}
        aria-label={t('Thêm {0}', name)}
        onPress={() => onChange(1)}
      >
        {addLabel ?? t('Thêm')}
      </Button>
    );
  return (
    <XStack
      width="100%"
      justifyContent="space-between"
      alignItems="center"
      backgroundColor="$subtle"
      borderRadius="$radius.button"
      flexShrink={0}
    >
      <Button
        intent="ghost"
        iconOnly
        compactIcon={compact}
        icon={Minus}
        disabled={disabled}
        aria-label={t('Bớt {0}', name)}
        onPress={() => onChange(-1)}
      />
      <Text minWidth={28} textAlign="center" fontSize={16} fontWeight="700" aria-live="polite">
        {qty}
      </Text>
      <Button
        intent="ghost"
        iconOnly
        compactIcon={compact}
        icon={Plus}
        disabled={disabled || !canAdd}
        aria-label={t('Thêm {0}', name)}
        onPress={() => onChange(1)}
      />
    </XStack>
  );
}
