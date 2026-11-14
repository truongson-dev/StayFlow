import { Card, ChevronRight, Clipboard, ContentActionCard, Package, Stack, Text, Wallet, XStack } from '@di/ui';
import { SummaryMoney } from './summary-money';
import { mobileDarkCardFrame, useMobileIconFrame } from '../../../shared/lib';

const appearances = {
  receivable: { Icon: Clipboard, surface: '$mobileIconSurface', color: '$actionTextThemed' },
  payable: { Icon: Wallet, surface: '$operationsWarningSurfaceThemed', color: '$actionWarningTextThemed' },
  stock: { Icon: Package, surface: '$mobileIconSurface', color: '$actionTextThemed' },
} as const;

/** Mobile debt figures share one card; low stock uses the same surface as a full-width destination row. */
export function BackOfficeMetricCard({
  kind,
  label,
  value,
  accessibilityLabel,
  onPress,
}: {
  kind: keyof typeof appearances;
  label: string;
  value: string;
  accessibilityLabel?: string;
  onPress?: () => void;
}) {
  const { Icon, surface, color } = appearances[kind];
  const { darkFrame } = useMobileIconFrame(kind === 'payable' ? 'actionWarningTextThemed' : 'actionTextThemed');
  const content = (
    <XStack flex={1} minWidth={0} padding={12} gap={8} alignItems="center">
      {kind === 'stock' && (
        <Stack
          width={36}
          height={36}
          borderRadius={12}
          backgroundColor={surface}
          alignItems="center"
          justifyContent="center"
          flexShrink={0}
          $theme-dark={darkFrame}
        >
          <Icon size={18} color={color} />
        </Stack>
      )}
      {kind === 'stock' ? (
        <>
          <Text flex={1} minWidth={0} fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
            {label}
          </Text>
          <Stack
            minWidth={32}
            minHeight={28}
            maxWidth="45%"
            flexShrink={1}
            paddingHorizontal={8}
            paddingVertical={4}
            alignItems="center"
            justifyContent="center"
          >
            {/* Named bold avoids the native font-face map falling back to medium. */}
            <Text
              textAlign="right"
              fontSize={14}
              lineHeight={20}
              fontWeight="bold"
              color="$primary"
              $theme-dark={{ color: '$actionTextThemed' }}
            >
              {value}
            </Text>
          </Stack>
        </>
      ) : (
        <Stack flex={1} minWidth={0} gap={6}>
          <XStack gap={6} alignItems="center" minHeight={20}>
            <Stack
              width={24}
              height={24}
              borderRadius="$circle"
              backgroundColor={surface}
              alignItems="center"
              justifyContent="center"
              flexShrink={0}
              $theme-dark={darkFrame}
            >
              <Icon size={14} color={color} />
            </Stack>
            <Text flex={1} minWidth={0} fontSize={14} lineHeight={20} fontWeight="400" color="$mobileTextSecondary">
              {label}
            </Text>
            {onPress && <ChevronRight size={14} color="$mobileTextSecondary" />}
          </XStack>
          <Stack paddingLeft={2} minWidth={0}>
            <SummaryMoney value={value} fontSize={16} />
          </Stack>
        </Stack>
      )}
      {kind === 'stock' && onPress && <ChevronRight size={14} color="$mobileTextSecondary" />}
    </XStack>
  );
  return (
    <Card
      flex={kind === 'stock' ? undefined : 1}
      minWidth={0}
      padding={0}
      borderRadius={16}
      borderWidth={0}
      backgroundColor="$surfaceWhiteThemed"
      shadowColor="$shadowColor"
      shadowOpacity={0.7}
      shadowOffset={{ width: 0, height: 3 }}
      shadowRadius={8}
      elevation={3}
      overflow="visible"
      $theme-dark={mobileDarkCardFrame}
    >
      {onPress ? (
        <ContentActionCard appearance="plain" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress}>
          {content}
        </ContentActionCard>
      ) : (
        content
      )}
    </Card>
  );
}
