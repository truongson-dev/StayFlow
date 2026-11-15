import { useState } from 'react';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  Button,
  Text,
  XStack,
  YStack,
  MessageSquareText,
  CompactChatMessage,
  CompactChatBubble,
  CompactChatDate,
  ChatMessageText,
} from '@di/ui';
import {
  supportCategoryLabels,
  supportPartyLabels,
  ticketQueryOptions,
  ticketMessagesQueryOptions,
} from '@repo/entities/support';
import { accommodationQueryOptions, accommodationTimeZone } from '@repo/entities/property';
import type { SupportDependencies } from '@repo/features/manage-support-ticket';
import {
  formatStayTime,
  formatStayDay,
  formatStayClock,
  translateMessage,
  translateUi,
  useUiLanguage,
  type NavigationReporter,
} from '@/shared/lib';
import { QueryFeedback } from '@/widgets/operation-feedback';
import { SupportStatus } from './support-status';
import { SupportComposer } from './support-composer';
import { SupportFiles } from './support-files';

export function SupportCreatePage({
  dependencies,
  onCreated,
  onNavigationState,
}: {
  dependencies: SupportDependencies;
  onCreated(id: string): void;
  onNavigationState?: NavigationReporter;
}) {
  useUiLanguage();
  return (
    <YStack gap={16} minWidth={0}>
      <XStack
        gap={12}
        alignItems="center"
        padding={12}
        borderRadius={12}
        borderWidth={1}
        borderColor="$operationsBorderThemed"
        backgroundColor="$operationsInfoSurfaceThemed"
      >
        <MessageSquareText size={20} color="$operationsAccentThemed" />
        <Text flex={1} fontSize={13} lineHeight={20} color="$operationsTextMutedThemed">
          {translateUi('Mô tả rõ vấn đề và đính kèm ảnh để đội hỗ trợ dễ kiểm tra.')}
        </Text>
      </XStack>
      <SupportComposer dependencies={dependencies} onSent={onCreated} onNavigationState={onNavigationState} />
    </YStack>
  );
}
export function SupportDetailPage({
  dependencies: d,
  id,
  actorId,
  actorType,
  onNavigationState,
}: {
  dependencies: SupportDependencies;
  id: string;
  actorId: string;
  actorType: string;
  onNavigationState?: NavigationReporter;
}) {
  useUiLanguage();
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  // The desk always works in a hotel; only the Agency's own tickets have none.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId ?? ''), enabled: false }).data,
  );
  const ticket = useQuery(ticketQueryOptions(d.client, d.sessionScope, d.accommodationId, id));
  const messages = useInfiniteQuery(ticketMessagesQueryOptions(d.client, d.sessionScope, d.accommodationId, id));
  const data = ticket.data;
  const [detailsOpen, setDetailsOpen] = useState(false);
  return (
    <YStack flex={1} minHeight={0} minWidth={0} gap={0}>
      <QueryFeedback
        pending={ticket.isPending}
        error={ticket.error}
        loaded={!!ticket.data}
        onRetry={() => void ticket.refetch()}
      />
      {data && (
        <>
          <XStack
            gap={8}
            alignItems="center"
            paddingVertical={8}
            flexWrap="wrap"
            borderBottomWidth={1}
            borderColor="$operationsBorderThemed"
            flexShrink={0}
          >
            <Text flex={1} minWidth={0} numberOfLines={1} fontSize={13} fontWeight="600">
              {translateMessage(supportCategoryLabels[data.category])}
            </Text>
            <SupportStatus status={data.status} />
            <Button
              intent="link"
              aria-haspopup="dialog"
              aria-expanded={detailsOpen}
              onPress={() => setDetailsOpen(true)}
            >
              {translateUi('Xem chi tiết')}
            </Button>
          </XStack>
          <YStack
            flex={1}
            minHeight={0}
            gap={12}
            paddingVertical={12}
            paddingHorizontal={4}
            style={{ overflowY: 'auto', overscrollBehavior: 'contain' }}
            role="region"
            aria-label={translateUi('Trao đổi hỗ trợ')}
          >
            <QueryFeedback
              pending={messages.isPending}
              error={messages.error}
              loaded={!!messages.data}
              onRetry={() => void messages.refetch()}
            />
            {messages.data?.pages[0]?.items.length === 0 && (
              <YStack flex={1} justifyContent="center" padding={20}>
                <Text textAlign="center" fontSize={13} muted>
                  {translateUi('Chưa có phản hồi. Bạn có thể bổ sung thông tin bên dưới.')}
                </Text>
              </YStack>
            )}
            {messages.data?.pages
              .flatMap((page) => page.items)
              .map((message, index, items) => {
                const mine = message.senderId === actorId && message.senderType === actorType;
                return (
                  <YStack key={message.id} gap={12}>
                    {(index === 0 ||
                      formatStayDay(items[index - 1]!.createdAt, timeZone) !==
                        formatStayDay(message.createdAt, timeZone)) && (
                      <CompactChatDate label={formatStayDay(message.createdAt, timeZone)} plain />
                    )}
                    <CompactChatMessage
                      own={mine}
                      sender={mine ? translateUi('Bạn') : translateMessage(supportPartyLabels[message.senderType])}
                      time={formatStayClock(message.createdAt, timeZone)}
                    >
                      <YStack maxWidth="90%" minWidth={0} gap={4}>
                        <CompactChatBubble own={mine}>
                          <ChatMessageText selectable>{message.content}</ChatMessageText>
                        </CompactChatBubble>
                        <SupportFiles dependencies={d} ticketId={id} messageId={message.id} />
                      </YStack>
                    </CompactChatMessage>
                  </YStack>
                );
              })}
            {messages.hasNextPage && (
              <Button
                intent="ghost"
                disabled={messages.isFetchingNextPage}
                onPress={() => void messages.fetchNextPage()}
              >
                {translateUi('Xem thêm phản hồi')}
              </Button>
            )}
          </YStack>
          <SupportComposer
            dependencies={d}
            ticketId={id}
            onSent={() => void messages.refetch()}
            onNavigationState={onNavigationState}
          />
          {detailsOpen && (
            <ContentDialog
              title={translateUi('Chi tiết yêu cầu')}
              closePlacement="header"
              closeLabel={translateUi('Đóng chi tiết yêu cầu')}
              onClose={() => setDetailsOpen(false)}
            >
              <XStack gap={8} alignItems="center" justifyContent="space-between">
                <Text fontSize={13} fontWeight="600" color="$operationsAccentThemed">
                  {translateMessage(supportCategoryLabels[data.category])}
                </Text>
                <SupportStatus status={data.status} />
              </XStack>
              <Text fontSize={14} lineHeight={22} selectable style={{ overflowWrap: 'anywhere' }}>
                {data.content}
              </Text>
              <SupportFiles dependencies={d} ticketId={id} carousel />
              <YStack gap={6} paddingTop={12} borderTopWidth={1} borderColor="$operationsBorderThemed">
                <Text fontSize={12} muted>
                  {translateMessage(supportPartyLabels[data.senderType])} · {formatStayTime(data.createdAt, timeZone)}
                </Text>
                <Text fontSize={12} muted>
                  {translateUi('Bên xử lý: {0}', translateMessage(supportPartyLabels[data.handlingParty]))}
                </Text>
                <Text
                  fontSize={12}
                  lineHeight={18}
                  color="$operationsTextMutedThemed"
                  selectable
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {data.code}
                </Text>
              </YStack>
            </ContentDialog>
          )}
        </>
      )}
    </YStack>
  );
}
