import { SupportStatus } from './support-status';
import { useState, type ReactNode } from 'react';
import { Modal, ScrollView, KeyboardAvoidingView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ToastScope,
  ToastNotice,
  Button,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
  CompactChatMessage,
  CompactChatBubble,
  CompactChatDate,
  MobileChatHeader,
  MobileChatText,
  mobileChatLayout,
  Info,
} from '../../../shared/mobile-ui';
import { ContentDialog } from '@di/ui/option-dialog.native';
import {
  supportCategoryLabels,
  supportPartyLabels,
  ticketQueryOptions,
  ticketMessagesQueryOptions,
} from '@repo/entities/support';
import type { SupportDependencies } from '@repo/features/manage-support-ticket';
import { useMobileText } from '../../../shared/lib';
import { SupportComposer } from './support-composer';
import { SupportFiles } from './support-files';
export function SupportChat({
  d,
  id,
  actorId,
  actorType,
  baseUrl,
  headers,
  onBack,
  onState,
  discard,
}: {
  d: SupportDependencies;
  id: string;
  actorId: string;
  actorType: string;
  baseUrl: string;
  headers: Record<string, string>;
  onBack(): void;
  onState(dirty: boolean, busy: boolean): void;
  discard?: ReactNode;
}) {
  const { t, message: copy, errorText, formatDateTime, formatDate, formatClock, hotelDay } = useMobileText();
  const ticket = useQuery(ticketQueryOptions(d.client, d.sessionScope, d.accommodationId, id));
  const messages = useInfiniteQuery(ticketMessagesQueryOptions(d.client, d.sessionScope, d.accommodationId, id));
  const threadMessages = messages.data?.pages.flatMap((page) => page.items) ?? [];
  const [detailsOpen, setDetailsOpen] = useState(false);
  const fileProps = { d, id, baseUrl, headers };
  return (
    <Modal visible animationType="slide" onRequestClose={onBack}>
      <ToastScope placement="top">
        <SafeAreaView style={{ flex: 1 }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
            <Stack flex={1} minHeight={0} backgroundColor="$surfaceWhiteThemed">
              <MobileChatHeader
                title={t('Trao đổi hỗ trợ')}
                onBack={onBack}
                subtitle={
                  ticket.data && (
                    <XStack gap={6} alignItems="center" flexWrap="wrap">
                      <Text fontSize={12} color="$mobileMessageMeta">
                        {copy(supportCategoryLabels[ticket.data.category])}
                      </Text>
                      <SupportStatus status={ticket.data.status} />
                    </XStack>
                  )
                }
                action={
                  ticket.data && (
                    <Button intent="ghost" iconOnly aria-label={t('Xem chi tiết')} onPress={() => setDetailsOpen(true)}>
                      <Info size={20} color="$actionTextThemed" />
                    </Button>
                  )
                }
              />
              {ticket.isPending && <LoadingSkeleton variant="chat" />}
              {ticket.isError && (
                <ToastNotice
                  tone="error"
                  eventKey={ticket.error}
                  action={{ label: t('Thử lại'), onPress: () => void ticket.refetch() }}
                >
                  {errorText(ticket.error)}
                </ToastNotice>
              )}
              {ticket.isError && !ticket.data && (
                <LoadFailedState message={t('Chưa tải được yêu cầu hỗ trợ.')} onRetry={() => void ticket.refetch()} />
              )}
              {ticket.data && (
                <>
                  <ScrollView
                    style={{ flex: 1 }}
                    contentContainerStyle={{
                      flexGrow: 1,
                      gap: mobileChatLayout.messageGap,
                      padding: mobileChatLayout.gutter,
                    }}
                    keyboardShouldPersistTaps="handled"
                  >
                    {messages.isPending && <LoadingSkeleton variant="chat" />}
                    {messages.isError && (
                      <ToastNotice
                        tone="error"
                        eventKey={messages.error}
                        action={{ label: t('Tải lại phản hồi'), onPress: () => void messages.refetch() }}
                      >
                        {errorText(messages.error)}
                      </ToastNotice>
                    )}
                    {messages.isError && !messages.data && (
                      <LoadFailedState message={t('Chưa tải được phản hồi.')} onRetry={() => void messages.refetch()} />
                    )}
                    {messages.data?.pages[0]?.items.length === 0 && (
                      <Stack flex={1} justifyContent="center" padding={16}>
                        <Text textAlign="center" fontSize={14} color="$muted">
                          {t('Chưa có phản hồi. Bạn có thể bổ sung thông tin bên dưới.')}
                        </Text>
                      </Stack>
                    )}
                    {threadMessages.map((message, index) => {
                      const mine = message.senderId === actorId && message.senderType === actorType;
                      return (
                        <Stack key={message.id} gap={14}>
                          {(index === 0 ||
                            hotelDay(threadMessages[index - 1]!.createdAt) !== hotelDay(message.createdAt)) && (
                            <CompactChatDate plain label={formatDate(message.createdAt)} />
                          )}
                          <CompactChatMessage
                            own={mine}
                            sender={mine ? t('Bạn') : copy(supportPartyLabels[message.senderType])}
                            time={formatClock(message.createdAt)}
                          >
                            <Stack width="90%" gap={4} alignItems={mine ? 'flex-end' : 'flex-start'}>
                              <CompactChatBubble own={mine}>
                                <MobileChatText selectable>{message.content}</MobileChatText>
                              </CompactChatBubble>
                              <Stack alignSelf="stretch">
                                <SupportFiles {...fileProps} messageId={message.id} />
                              </Stack>
                            </Stack>
                          </CompactChatMessage>
                        </Stack>
                      );
                    })}
                    {messages.hasNextPage && (
                      <Button
                        intent="ghost"
                        disabled={messages.isFetchingNextPage}
                        onPress={() => void messages.fetchNextPage()}
                      >
                        {t('Xem thêm phản hồi')}
                      </Button>
                    )}
                  </ScrollView>
                  <SupportComposer d={d} ticketId={id} onState={onState} onSent={() => void messages.refetch()} />
                  {detailsOpen && (
                    <ContentDialog title={t('Chi tiết yêu cầu')} onClose={() => setDetailsOpen(false)}>
                      <XStack gap={8} justifyContent="space-between">
                        <Text fontSize={14} fontWeight="600">
                          {copy(supportCategoryLabels[ticket.data.category])}
                        </Text>
                        <SupportStatus status={ticket.data.status} />
                      </XStack>
                      <Text fontSize={14} lineHeight={18} selectable>
                        {ticket.data.content}
                      </Text>
                      <SupportFiles {...fileProps} carousel />
                      <Stack gap={6} paddingTop={12} borderTopWidth={1} borderColor="$operationsBorderThemed">
                        <Text fontSize={12} color="$muted">
                          {copy(supportPartyLabels[ticket.data.senderType])} ·{' '}
                          {formatDateTime(ticket.data.createdAt, false)}
                        </Text>
                        <Text fontSize={12} color="$muted">
                          {t('Bên xử lý: {0}', copy(supportPartyLabels[ticket.data.handlingParty]))}
                        </Text>
                        <Text fontSize={12} selectable>
                          {ticket.data.code}
                        </Text>
                      </Stack>
                    </ContentDialog>
                  )}
                </>
              )}
              {discard}
            </Stack>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </ToastScope>
    </Modal>
  );
}
