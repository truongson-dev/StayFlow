import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Input, LoadFailedState, Text, ToastNotice, XStack, YStack } from '@di/ui';
import { MessageBubble } from '@di/ui/desktop.web';
import { checkoutChatQueryOptions, type CheckoutChat } from '@repo/entities/booking';
import { reservationCheckoutChatQueryOptions } from '@repo/entities/reservation';
import { messageHistoryQueryOptions, type Message } from '@repo/entities/conversation';
import { downloadAttachment } from '@repo/features/download-attachment';
import { claimCheckoutChatMutationOptions } from '@repo/features/claim-checkout-chat';
import { claimReservationCheckoutChatMutationOptions } from '@repo/features/claim-reservation-checkout-chat';
import { sendMessageMutationOptions, sendTextMessageSchema } from '@repo/features/send-message';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError } from '@/shared/lib';
import { consoleMultipart, saveConsoleFile } from '@/shared/platform';
import type { ReservationActionDependencies } from '../model/types';

type ChatTarget = { reservationId: string } | { bookingId: string; bookingRoomId: string };
type Props = {
  deps: ReservationActionDependencies;
  staffId: string;
  timeZone: string;
  canSend: boolean;
  target: ChatTarget;
};

/** Claim is explicit and scoped to the authoritative checkout attempt, never inferred from a booking ID. */
export function CheckoutChat(props: Props) {
  return 'reservationId' in props.target ? (
    <RoomChat {...props} reservationId={props.target.reservationId} />
  ) : (
    <BookingChat {...props} bookingId={props.target.bookingId} bookingRoomId={props.target.bookingRoomId} />
  );
}
function RoomChat(props: Props & { reservationId: string }) {
  const d = { ...props.deps, reservationId: props.reservationId };
  const read = useQuery({
    ...reservationCheckoutChatQueryOptions(d.client, d.sessionScope, d.accommodationId, d.reservationId),
    refetchInterval: 5000,
  });
  const claim = useMutation(claimReservationCheckoutChatMutationOptions(d));
  return (
    <ChatState
      {...props}
      chat={read.data}
      loading={read.isPending}
      failed={read.isError}
      claimError={claim.error}
      pending={claim.isPending}
      onRetry={() => void read.refetch()}
      onClaim={() => claim.mutate()}
    />
  );
}
function BookingChat(props: Props & { bookingId: string; bookingRoomId: string }) {
  const d = { ...props.deps, bookingId: props.bookingId, bookingRoomId: props.bookingRoomId };
  const read = useQuery({ ...checkoutChatQueryOptions(d), refetchInterval: 5000 });
  const claim = useMutation(claimCheckoutChatMutationOptions(d));
  return (
    <ChatState
      {...props}
      chat={read.data}
      loading={read.isPending}
      failed={read.isError}
      claimError={claim.error}
      pending={claim.isPending}
      onRetry={() => void read.refetch()}
      onClaim={() => claim.mutate()}
    />
  );
}
function ChatState(
  props: Props & {
    chat?: CheckoutChat | null;
    loading: boolean;
    failed: boolean;
    claimError: unknown;
    pending: boolean;
    onRetry: () => void;
    onClaim: () => void;
  },
) {
  const { t, message } = useConsoleText();
  return (
    <YStack gap={12}>
      <Text fontWeight="600">{t('Trao đổi với khách')}</Text>
      {props.loading ? (
        <Text muted>{t('Đang tải…')}</Text>
      ) : props.failed ? (
        <LoadFailedState message={t('Chưa tải được hội thoại.')} onRetry={props.onRetry} />
      ) : !props.chat ? (
        <Button intent="ghost" disabled={props.pending} onPress={props.onClaim}>
          {t('Nhận trao đổi với khách')}
        </Button>
      ) : props.chat.receptionist.id !== props.staffId ? (
        <Text muted>{t('{0} đang trao đổi với khách.', props.chat.receptionist.name)}</Text>
      ) : (
        <Conversation key={props.chat.channelId} {...props} chat={props.chat} />
      )}
      {props.claimError != null && (
        <ToastNotice eventKey={props.claimError}>{message(requestError(props.claimError))}</ToastNotice>
      )}
    </YStack>
  );
}
function Conversation({ deps, staffId, timeZone, canSend, chat }: Props & { chat: CheckoutChat }) {
  const { t, message, intl } = useConsoleText();
  const d = { ...deps, channelId: chat.channelId, multipart: consoleMultipart };
  const history = useQuery({ ...messageHistoryQueryOptions(d), refetchInterval: 5000 });
  const send = useMutation(sendMessageMutationOptions(d).text);
  const [body, setBody] = useState('');
  const retry = useRef<{ body: string; clientMessageId: string } | null>(null);
  const locked = useRef(false);
  // A composer keeps Send disabled while there is nothing to send (owner Q2).
  const empty = !body.trim();
  const submit = async () => {
    if (locked.current || chat.readOnly || !canSend) return;
    const input =
      retry.current?.body === body.trim() ? retry.current : { body: body.trim(), clientMessageId: crypto.randomUUID() };
    if (!sendTextMessageSchema.safeParse(input).success) return;
    retry.current = input;
    locked.current = true;
    try {
      await send.mutateAsync(input);
      setBody('');
      retry.current = null;
    } catch {
      /* Keep the same ID for an explicit retry after an uncertain write. */
    } finally {
      locked.current = false;
    }
  };
  return (
    <YStack gap={12}>
      <YStack gap={12} maxHeight={280} overflow="scroll" role="log" aria-label={t('Trao đổi với khách')}>
        {history.data?.map((item) => (
          <MessageBubble
            key={item.id}
            own={item.senderStaffId === staffId}
            author={item.senderName ?? t(item.senderReservationId ? 'Khách' : 'Nhân viên')}
            timestamp={formatDateTime(item.createdAt, intl, timeZone)}
            attachments={
              <YStack>
                {item.attachments.map((file) => (
                  <ChatFile key={file.id} deps={deps} channelId={chat.channelId} messageId={item.id} file={file} />
                ))}
              </YStack>
            }
          >
            <Text fontSize={14}>{item.body}</Text>
          </MessageBubble>
        ))}
        {history.isPending && <Text muted>{t('Đang tải…')}</Text>}
        {history.isError && (
          <LoadFailedState message={t('Chưa tải được hội thoại.')} onRetry={() => void history.refetch()} />
        )}
        {history.isSuccess && !history.data.length && <Text muted>{t('Chưa có tin nhắn.')}</Text>}
      </YStack>
      {chat.readOnly ? (
        <Text muted>{t('Hội thoại đã kết thúc.')}</Text>
      ) : (
        canSend && (
          <XStack gap={8} alignItems="center">
            <Input
              flex={1}
              aria-label={t('Tin nhắn')}
              value={body}
              maxLength={10000}
              disabled={send.isPending}
              onChangeText={setBody}
            />
            <Button disabled={send.isPending || empty} onPress={() => void submit()}>
              {t('Gửi')}
            </Button>
          </XStack>
        )
      )}
      {send.error && <ToastNotice eventKey={send.error}>{message(requestError(send.error))}</ToastNotice>}
    </YStack>
  );
}
function ChatFile({
  deps,
  channelId,
  messageId,
  file,
}: {
  deps: ReservationActionDependencies;
  channelId: string;
  messageId: string;
  file: Message['attachments'][number];
}) {
  const { t, message } = useConsoleText();
  const download = useMutation({
    retry: false,
    mutationFn: async () => {
      const blob = await downloadAttachment(deps, { kind: 'message', channelId, messageId, attachmentId: file.id });
      await saveConsoleFile(blob, file.originalFilename ?? 'attachment');
    },
  });
  return (
    <YStack>
      <Button intent="ghost" disabled={download.isPending} onPress={() => download.mutate()}>
        {file.originalFilename ?? t('Tải tệp')}
      </Button>
      {download.error && <ToastNotice eventKey={download.error}>{message(requestError(download.error))}</ToastNotice>}
    </YStack>
  );
}
