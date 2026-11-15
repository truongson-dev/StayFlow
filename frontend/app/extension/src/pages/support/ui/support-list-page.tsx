import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, InteractionRow, Text, XStack, YStack, MessageSquareText, Plus, ChevronRight } from '@di/ui';
import { accommodationQueryOptions, accommodationTimeZone } from '@repo/entities/property';
import { supportCategoryLabels, ticketsQueryOptions } from '@repo/entities/support';
import type { SupportDependencies } from '@repo/features/manage-support-ticket';
import { QueryFeedback, PageNavigation } from '@/widgets/operation-feedback';
import { formatStayTime, translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import { SupportStatus } from './support-status';

export function SupportListPage({
  dependencies: d,
  onCreate,
  onOpen,
}: {
  dependencies: SupportDependencies;
  onCreate(): void;
  onOpen(id: string): void;
}) {
  useUiLanguage();
  const [page, setPage] = useState(0);
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  // The desk always works in a hotel; only the Agency's own tickets have none.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId ?? ''), enabled: false }).data,
  );
  const query = useQuery(ticketsQueryOptions(d.client, d.sessionScope, d.accommodationId, page));
  return (
    <YStack gap={16} minWidth={0}>
      <YStack
        gap={12}
        padding={14}
        borderRadius={12}
        borderWidth={1}
        borderColor="$operationsBorderThemed"
        backgroundColor="$surfaceWhiteThemed"
      >
        <XStack gap={12} alignItems="center">
          <MessageSquareText size={22} color="$operationsAccentThemed" />
          <YStack flex={1} minWidth={0} gap={4}>
            <Text variant="subtitle" fontWeight="700">
              {translateUi('Chúng tôi sẵn sàng hỗ trợ')}
            </Text>
            <Text fontSize={13} lineHeight={19} color="$operationsTextMutedThemed">
              {translateUi('Gửi vấn đề và theo dõi phản hồi ngay tại đây.')}
            </Text>
          </YStack>
        </XStack>
        <Button onPress={onCreate}>
          <Plus size={17} color="$primaryForeground" />
          {translateUi('Tạo yêu cầu hỗ trợ')}
        </Button>
      </YStack>
      <YStack gap={12}>
        <Text fontSize={14} fontWeight="700">
          {translateUi('Yêu cầu của khách sạn')}
        </Text>
        <QueryFeedback
          pending={query.isPending}
          error={query.error}
          loaded={!!query.data}
          onRetry={() => void query.refetch()}
        />
        {query.data?.items.length === 0 && (
          <YStack paddingVertical={28} gap={8} alignItems="center">
            <MessageSquareText size={30} color="$operationsTextMutedThemed" />
            <Text fontSize={14} fontWeight="600">
              {translateUi('Chưa có yêu cầu hỗ trợ')}
            </Text>
            <Text fontSize={13} muted textAlign="center">
              {translateUi('Các yêu cầu của khách sạn sẽ xuất hiện tại đây.')}
            </Text>
          </YStack>
        )}
        {query.data?.items.map((ticket) => (
          <InteractionRow
            key={ticket.id}
            borderWidth={1}
            borderRadius={12}
            borderColor="$operationsBorderThemed"
            backgroundColor="$surfaceWhiteThemed"
            padding={12}
            onPress={() => onOpen(ticket.id)}
            aria-label={translateUi('Xem yêu cầu: {0}', ticket.content)}
          >
            <YStack width="100%" minWidth={0} gap={10}>
              <XStack gap={8} alignItems="center" justifyContent="space-between">
                <Text
                  flex={1}
                  minWidth={0}
                  numberOfLines={1}
                  textAlign="left"
                  fontSize={12}
                  fontWeight="600"
                  color="$operationsAccentThemed"
                >
                  {translateMessage(supportCategoryLabels[ticket.category])}
                </Text>
                <SupportStatus status={ticket.status} />
              </XStack>
              <Text fontSize={14} lineHeight={21} fontWeight="600" textAlign="left" numberOfLines={2}>
                {ticket.content}
              </Text>
              <XStack gap={8} alignItems="center">
                <Text flex={1} minWidth={0} fontSize={12} color="$operationsTextMutedThemed" numberOfLines={1}>
                  {ticket.code}
                </Text>
                <Text fontSize={12} color="$operationsTextMutedThemed">
                  {formatStayTime(ticket.createdAt, timeZone)}
                </Text>
                <ChevronRight size={14} color="$operationsTextMutedThemed" />
              </XStack>
            </YStack>
          </InteractionRow>
        ))}
        <PageNavigation
          soft
          page={page}
          hasNext={query.data?.hasNext ?? false}
          busy={query.isFetching}
          onPage={setPage}
        />
      </YStack>
    </YStack>
  );
}
