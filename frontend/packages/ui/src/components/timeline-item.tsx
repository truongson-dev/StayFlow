import { XStack, YStack } from 'tamagui';
import { CheckCircle } from '../icons';
import { Text } from './typography';

/**
 * One recorded activity: every item has already happened, so each shows a check; [last] only ends the connector.
 * [detail] is an optional remark under the step, e.g. the note a housekeeper left on completion.
 */
export function TimelineItem({
  title,
  time,
  detail,
  last = false,
}: {
  title: string;
  time: string;
  detail?: string;
  last?: boolean;
}) {
  return (
    <XStack gap="$md" alignItems="stretch">
      <YStack alignItems="center" width={24} flexShrink={0}>
        <CheckCircle size={24} color="$primary" />
        {!last && <YStack flex={1} width={2} backgroundColor="$primary" minHeight={24} aria-hidden />}
      </YStack>
      <YStack flex={1} minWidth={0} gap="$xs" paddingBottom="$lg">
        <Text fontWeight="500">{title}</Text>
        <Text variant="caption" muted>
          {time}
        </Text>
        {detail && <Text>{detail}</Text>}
      </YStack>
    </XStack>
  );
}
