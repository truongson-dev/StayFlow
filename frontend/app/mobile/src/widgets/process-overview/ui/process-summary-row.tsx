import { Card, ChevronRight, Stack, Text, XStack } from '@di/ui';
import {
  processStatusLabel,
  processSummaryActivity,
  processSummaryInsight,
  type ProcessSummary,
} from '@repo/entities/process-map';
import { mobileListCardFrame, useMobileText } from '../../../shared/lib';
import { summaryColors } from '../lib/process-status';

/** One process with its verdict. `framed` draws it as a standalone card; unframed rows sit inside a shared surface. */
export function ProcessSummaryRow({
  process,
  framed = false,
  onOpen,
}: {
  process: ProcessSummary;
  framed?: boolean;
  onOpen: () => void;
}) {
  const { t, message } = useMobileText();
  const [, tone] = summaryColors(process.status);
  const activity = processSummaryActivity(process);

  const row = (
    <XStack
      alignItems="center"
      gap={8}
      paddingVertical={12}
      paddingHorizontal="$md"
      accessible
      accessibilityRole="button"
      accessibilityLabel={t('Mở quy trình {0}, {1}', process.name, message(processStatusLabel(process.status)))}
      onPress={onOpen}
      pressStyle={{ backgroundColor: '$subtle' }}
    >
      <Stack flex={1} minWidth={0} gap={2}>
        <XStack gap={6} alignItems="center">
          <Stack width={6} height={6} borderRadius={3} backgroundColor={tone} />
          <Text flex={1} fontSize={12} lineHeight={16} fontWeight="600" color={tone}>
            {message(processStatusLabel(process.status))}
          </Text>
          <Text fontSize={12} lineHeight={16} color="$mobileTextSecondary">
            v{process.processVersion}
          </Text>
        </XStack>
        <Text numberOfLines={1} fontSize={14} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
          {process.name}
        </Text>
        <Text numberOfLines={1} fontSize={12} lineHeight={18} color="$mobileTextSecondary">
          {[message(processSummaryInsight(process)), activity && message(activity)].filter(Boolean).join(' · ')}
        </Text>
      </Stack>
      <ChevronRight size={16} color="$mobileTextSecondary" />
    </XStack>
  );

  if (framed) {
    return (
      <Card padding={0} overflow="visible" {...mobileListCardFrame}>
        <Stack borderRadius={15} overflow="hidden">
          {row}
        </Stack>
      </Card>
    );
  }

  return row;
}
