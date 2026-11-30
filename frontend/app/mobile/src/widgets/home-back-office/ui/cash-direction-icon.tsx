import { ArrowLeft, ArrowRight, Stack } from '@di/ui';
import type { CashDirection } from '@repo/entities/cash-book';

/** One mobile receipt/payment glyph for summary cards and cash-book rows. */
export function CashDirectionIcon({
  direction,
  muted = false,
  size = 14,
}: {
  direction: CashDirection;
  muted?: boolean;
  size?: number;
}) {
  const color = muted
    ? '$mobileTextSecondary'
    : direction === 'IN'
      ? '$operationsSuccessTextThemed'
      : '$operationsDangerTextThemed';
  const Icon = direction === 'IN' ? ArrowLeft : ArrowRight;
  return (
    <Stack
      width={size}
      height={size}
      borderRadius="$circle"
      borderWidth={1}
      borderColor={color}
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      rotate="-45deg"
    >
      <Icon size={size - 4} color={color} />
    </Stack>
  );
}
