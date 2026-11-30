import { Button, CheckCircle, Text, XStack, YStack } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

/** The plain question a check-in step asks. */
export function CheckInStepHeading({ title, helper }: { title: string; helper?: string }) {
  return (
    <YStack gap={4} minWidth={0}>
      <Text role="heading" aria-level={3} fontSize={18} lineHeight={24} fontWeight="700">
        {title}
      </Text>
      {helper && <Text muted>{helper}</Text>}
    </YStack>
  );
}

/** What the earlier steps settled; each entry goes back to its step. */
export function CheckInRecap({
  items,
}: {
  items: readonly { label: string; editLabel: string; onEdit: () => void }[];
}) {
  const { t } = useConsoleText();
  return (
    <XStack flexWrap="wrap" gap={16} paddingTop={12} borderTopWidth={1} borderColor="$desktopDivider">
      {items.map((item) => (
        <XStack key={item.label} alignItems="center" gap={8} minWidth={0}>
          <CheckCircle size={18} color="$primary" aria-hidden />
          <Text>{item.label}</Text>
          <Button intent="link" aria-label={item.editLabel} onPress={item.onEdit}>
            {t('Sửa')}
          </Button>
        </XStack>
      ))}
    </XStack>
  );
}
