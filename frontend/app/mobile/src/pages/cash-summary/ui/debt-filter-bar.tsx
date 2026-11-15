import { InteractionRow, Stack, Text, XStack } from '@di/ui';
import type { DebtKind } from '@repo/entities/debt';
import { useMobileText } from '../../../shared/lib';
import { debtKindLabels } from '../lib/cash-summary-labels';

/** Visible debt filters; the page retains the selection and existing filtering rules. */
export function DebtFilterBar({
  kind,
  overdue,
  onKindChange,
  onOverdueChange,
}: {
  kind: 'all' | DebtKind;
  overdue: boolean;
  onKindChange: (kind: 'all' | DebtKind) => void;
  onOverdueChange: (overdue: boolean) => void;
}) {
  const { t } = useMobileText();
  return (
    <XStack gap={12} flexWrap="wrap" alignItems="center" justifyContent="space-between">
      <XStack gap={6} accessibilityRole="radiogroup" accessibilityLabel={t('Lọc công nợ')}>
        {(['all', 'AR', 'AP'] as const).map((value) => (
          <InteractionRow
            key={value}
            intent={kind === value ? 'primary' : 'outline'}
            height={32}
            minHeight={32}
            hitSlop={6}
            borderRadius="$circle"
            paddingHorizontal={10}
            paddingVertical={0}
            justifyContent="center"
            accessibilityRole="radio"
            accessibilityState={{ checked: kind === value }}
            onPress={() => onKindChange(value)}
          >
            <Text
              fontSize={14}
              lineHeight={20}
              fontWeight={kind === value ? '600' : '400'}
              color={kind === value ? '$primaryForeground' : '$mobileTextSecondary'}
            >
              {value === 'all' ? t('Tất cả') : t(debtKindLabels[value])}
            </Text>
          </InteractionRow>
        ))}
      </XStack>
      <InteractionRow
        intent="outline"
        height={32}
        minHeight={32}
        hitSlop={6}
        borderRadius="$circle"
        paddingHorizontal={10}
        paddingVertical={0}
        gap={6}
        accessibilityRole="switch"
        accessibilityLabel={t('Chỉ công nợ quá hạn')}
        accessibilityState={{ checked: overdue }}
        onPress={() => onOverdueChange(!overdue)}
      >
        <Text fontSize={14} lineHeight={20} color={overdue ? '$primary' : '$mobileTextSecondary'}>
          {t('Quá hạn')}
        </Text>
        <XStack
          width={28}
          height={16}
          padding={2}
          borderRadius="$circle"
          backgroundColor={overdue ? '$primary' : '$mobileBorderMuted'}
          justifyContent={overdue ? 'flex-end' : 'flex-start'}
          aria-hidden
        >
          <Stack width={12} height={12} borderRadius="$circle" backgroundColor="$surfaceWhiteThemed" />
        </XStack>
      </InteractionRow>
    </XStack>
  );
}
