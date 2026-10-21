import type { ReactNode } from 'react';
import { ChevronRight, LogIn, LogOut } from '../icons';
import { ContentActionCard } from './content-action-card';
import { YStack as Stack, XStack } from 'tamagui';
import { Text } from './typography';

export interface MobileDashboardMetricCardProps {
  accessibilityLabel?: string;
  icon: ReactNode;
  value: string;
  label: string;
  onPress?: () => void;
}

/** Compact dashboard destination card for a single caller-formatted figure. */
export function MobileDashboardMetricCard({
  accessibilityLabel,
  icon,
  value,
  label,
  onPress,
}: MobileDashboardMetricCardProps) {
  const content = (
    <XStack flex={1} minHeight={48} alignItems="center" gap={7}>
      {icon}
      <Stack flex={1} minWidth={0} gap={2}>
        <Text fontSize={14} lineHeight={19} fontWeight="600" color="$mobileTextPrimary">
          {value}
        </Text>
        <Text fontSize={11} lineHeight={16} color="$mobileTextSecondary">
          {label}
        </Text>
      </Stack>
      {onPress && <ChevronRight size={13} color="$mobileTextSecondary" />}
    </XStack>
  );

  return (
    <Stack
      flex={1}
      minWidth={0}
      paddingHorizontal="$md"
      paddingVertical={4}
      borderRadius={10}
      borderWidth={0.5}
      borderColor="$mobileBorderMuted"
      backgroundColor="$surfaceWhiteThemed"
    >
      {onPress ? (
        <ContentActionCard appearance="plain" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress}>
          {content}
        </ContentActionCard>
      ) : (
        content
      )}
    </Stack>
  );
}

export interface MobileDashboardCashCardProps {
  accessibilityLabel?: string;
  title: string;
  receivedLabel: string;
  receivedValue: string;
  paidLabel: string;
  paidValue: string;
  accountingDate: string;
  onPress?: () => void;
}

/** Dashboard cash summary; callers provide all labels, amounts, and the accounting date. */
export function MobileDashboardCashCard({
  accessibilityLabel,
  title,
  receivedLabel,
  receivedValue,
  paidLabel,
  paidValue,
  accountingDate,
  onPress,
}: MobileDashboardCashCardProps) {
  const content = (
    <Stack flex={1} gap={10}>
      <XStack alignItems="center" gap={8}>
        <Text flex={1} fontSize={15} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
          {title}
        </Text>
        {onPress && <ChevronRight size={16} color="$primary" />}
      </XStack>
      <XStack gap={12}>
        <XStack flex={1} minWidth={0} alignItems="center" gap={8}>
          <LogIn size={20} color="$desktopSuccessText" />
          <Stack flex={1} minWidth={0} gap={2}>
            <Text fontSize={16} lineHeight={21} fontWeight="600" color="$mobileTextPrimary">
              {receivedValue}
            </Text>
            <Text fontSize={11} lineHeight={16} color="$mobileTextSecondary">
              {receivedLabel}
            </Text>
          </Stack>
        </XStack>
        <Stack width={0.5} backgroundColor="$mobileBorderMuted" />
        <XStack flex={1} minWidth={0} alignItems="center" gap={8}>
          <LogOut size={20} color="$desktopWarningText" />
          <Stack flex={1} minWidth={0} gap={2}>
            <Text fontSize={16} lineHeight={21} fontWeight="600" color="$mobileTextPrimary">
              {paidValue}
            </Text>
            <Text fontSize={11} lineHeight={16} color="$mobileTextSecondary">
              {paidLabel}
            </Text>
          </Stack>
        </XStack>
      </XStack>
      <Text fontSize={10} lineHeight={15} color="$mobileTextSecondary">
        {accountingDate}
      </Text>
    </Stack>
  );

  return (
    <Stack
      padding={12}
      paddingHorizontal="$md"
      gap={8}
      backgroundColor="$surfaceWhiteThemed"
      borderRadius={12}
      borderWidth={0.5}
      borderColor="$mobileBorderMuted"
    >
      {onPress ? (
        <ContentActionCard appearance="plain" accessibilityLabel={accessibilityLabel ?? title} onPress={onPress}>
          {content}
        </ContentActionCard>
      ) : (
        content
      )}
    </Stack>
  );
}
