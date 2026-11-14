import { useQuery } from '@tanstack/react-query';
import { Card, LoadFailedState, LoadingSkeleton, Stack, Text, ToastNotice, XStack } from '@di/ui';
import { taskCategoryLabels, taskOfferQueryOptions, taskStatusLabels, taskStatusTones } from '@repo/entities/task';
import type { HttpClient } from '@repo/shared/api';
import { useMobileText } from '../../../shared/lib';
import { MobileTaskStatusChip } from '../../../widgets/task-card';
import { taskOfferOutcome } from '../lib/task-offer-outcome';

/**
 * Opening a stale offer (from a notification or a cached list) shows how it ended instead of a bare 403, like
 * Mews and OPERA housekeeping show who holds a task once it leaves the shared queue.
 */
export function TaskOfferOutcome({
  client,
  sessionScope,
  accommodationId,
  id,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  id: string;
}) {
  const { t, message, errorText, formatDateTime } = useMobileText();
  const offer = useQuery(taskOfferQueryOptions(client, sessionScope, accommodationId, id));
  if (offer.isPending) return <LoadingSkeleton variant="detail" accessibilityLabel={t('Đang tải công việc')} />;
  if (offer.isError)
    return (
      <>
        <ToastNotice tone="error" eventKey={offer.error}>
          {errorText(offer.error)}
        </ToastNotice>
        {/* The failed load stays explained, with its retry, after the toast is gone (R7-console-02). */}
        <LoadFailedState message={t('Chưa tải được công việc.')} onRetry={() => void offer.refetch()} />
      </>
    );
  const current = offer.data;
  return (
    <Card padding={14} paddingHorizontal="$md" gap={10}>
      <XStack gap={10} alignItems="flex-start">
        <Text flex={1} minWidth={0} fontSize={15} lineHeight={20} fontWeight="600">
          {message(taskCategoryLabels[current.category])}
        </Text>
        <Stack maxWidth="45%">
          <MobileTaskStatusChip
            status={message(taskStatusLabels[current.status])}
            tone={taskStatusTones[current.status]}
          />
        </Stack>
      </XStack>
      <Text fontSize={14} lineHeight={18}>
        {current.content}
      </Text>
      <Text fontSize={14} lineHeight={18} fontWeight="600">
        {message(taskOfferOutcome(current))}
      </Text>
      <Text fontSize={12} lineHeight={18} color="$operationsTextMutedThemed">
        {t('Cập nhật lúc {0}', formatDateTime(current.updatedAt))}
      </Text>
    </Card>
  );
}
