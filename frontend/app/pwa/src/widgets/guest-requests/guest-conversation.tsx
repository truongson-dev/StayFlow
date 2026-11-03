import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  ScrollView,
  MessageBubble,
  Text,
  YStack,
  Spinner,
  ChatMessageText,
} from '@di/ui';
import { ServiceStateIllustration } from '@di/ui/service-state.web';
import { MessageComposer } from '@di/ui/message-composer.web';
import { MediaViewer } from '@di/ui/media-viewer.web';
import {
  getMessageSenderLabel,
  messageHistoryQueryOptions,
  type Message,
  validateMessageFiles,
} from '@repo/entities/conversation';
import { sendMessageMutationOptions } from '@repo/features/send-message';
import { createAttachmentPreview, createMessageId, filesFromInput, useElementSize } from '@/shared/platform';
import { describeRequestError, formatTime, useGuestText } from '@/shared/lib';
import { AttachmentPreview } from './attachment-preview';
import type {
  DownloadMessageAttachment,
  LoadMessageAttachment,
  SubscribeTaskChannel,
  GuestRequestDependencies,
  RequestChatDraft,
} from './types';

export interface GuestConversationProps {
  dependencies: GuestRequestDependencies;
  channelId: string;
  channelActive: boolean;
  assigned: boolean;
  visible: boolean;
  downloadAttachment: DownloadMessageAttachment;
  loadAttachment: LoadMessageAttachment;
  subscribeChannel: SubscribeTaskChannel;
  initialChatDraft?: RequestChatDraft;
  onChatDraftChange?: (draft: RequestChatDraft) => void;
  onChatPendingChange?: (pending: boolean) => void;
  onVisibilityChange?: (channelId: string, visible: boolean, messageIds?: readonly string[]) => void;
}

export function GuestConversation({
  dependencies: d,
  channelId,
  channelActive,
  assigned,
  visible,
  loadAttachment,
  downloadAttachment,
  subscribeChannel,
  initialChatDraft,
  onChatDraftChange,
  onChatPendingChange,
  onVisibilityChange,
}: GuestConversationProps) {
  const { t, locale, message } = useGuestText();
  useEffect(() => subscribeChannel(channelId), [channelId, subscribeChannel]);
  const messages = useQuery({ ...messageHistoryQueryOptions({ ...d, channelId }), refetchInterval: 5000 });
  useEffect(() => {
    onVisibilityChange?.(
      channelId,
      visible && Boolean(messages.data),
      messages.data?.map((item) => item.id),
    );
    return () => onVisibilityChange?.(channelId, false);
  }, [channelId, visible, messages.dataUpdatedAt, onVisibilityChange]);
  const mutations = sendMessageMutationOptions({ ...d, channelId });
  const text = useMutation(mutations.text);
  const media = useMutation(mutations.media);
  const [draft, setDraft] = useState<RequestChatDraft>(
    () => initialChatDraft ?? { body: '', files: [], clientMessageId: null },
  );
  const draftRef = useRef(draft);
  const changeDraft = (next: RequestChatDraft) => {
    draftRef.current = next;
    setDraft(next);
    onChatDraftChange?.(next);
  };
  const pending = text.isPending || media.isPending;
  useEffect(() => {
    onChatPendingChange?.(pending);
  }, [pending, onChatPendingChange]);
  const [fileIssue, setFileIssue] = useState<string | null>(null);
  const [draftFile, setDraftFile] = useState(0);
  const [draftPreview, setDraftPreview] = useState(false);
  const slot = useElementSize();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const followLatest = useRef(true);
  const items = messages.data ?? [];
  const [previews, setPreviews] = useState<readonly { name: string; url?: string; mediaType: string }[]>([]);
  useEffect(() => {
    const selected = draft.files.map((file) => ({
      ...file,
      preview: file.kind === 'blob' ? createAttachmentPreview(file.blob) : undefined,
    }));
    setPreviews(selected.map((file) => ({ name: file.name, mediaType: file.mediaType, url: file.preview?.url })));
    return () => {
      selected.forEach((file) => file.preview?.dispose());
    };
  }, [draft.files]);
  const draftIndex = Math.min(draftFile, Math.max(0, draft.files.length - 1));
  const preview = previews[draftIndex];
  const sender = (item: Message) =>
    getMessageSenderLabel(item, '', { self: t('Bạn'), guest: t('Bạn'), staff: t('Nhân viên') });
  const resetFailure = () => {
    text.reset();
    media.reset();
  };
  const sent = () => {
    changeDraft({ body: '', files: [], clientMessageId: null });
    setFileIssue(null);
    setDraftPreview(false);
    followLatest.current = true;
  };
  const failure = describeRequestError(text.error ?? media.error);
  return (
    <YStack flex={1} minHeight={0}>
      {visible && messages.isError && (
        <ToastNotice
          tone="error"
          eventKey={messages.error}
          action={{ label: t('Thử lại'), onPress: () => void messages.refetch() }}
        >
          {t('Chưa tải được tin nhắn.')}
        </ToastNotice>
      )}
      {visible && (text.isError || media.isError) && (
        <ToastNotice tone="error">
          {failure
            ? message(failure)
            : t('Tin nhắn chưa được gửi. Kiểm tra kết nối, định dạng và dung lượng tệp rồi thử lại.')}
        </ToastNotice>
      )}
      <YStack flex={1} minHeight={0} paddingHorizontal={12} paddingVertical={8} gap={8}>
        <YStack ref={slot.ref as never} flex={1} minHeight={0}>
          <ScrollView
            ref={scrollRef}
            role="log"
            aria-label={t('Tin nhắn')}
            onScroll={({ nativeEvent }) => {
              followLatest.current =
                nativeEvent.contentSize.height - nativeEvent.contentOffset.y - nativeEvent.layoutMeasurement.height <
                64;
            }}
            scrollEventThrottle={100}
            onContentSizeChange={() => {
              if (followLatest.current) scrollRef.current?.scrollToEnd({ animated: false });
            }}
            flex={1}
            minHeight={0}
            contentContainerStyle={{ gap: 12, paddingVertical: 8, flexGrow: 0, flexShrink: 0 }}
          >
            {messages.isPending && <Spinner aria-label={t('Đang tải tin nhắn')} />}
            {messages.isError && !messages.data && (
              <LoadFailedState message={t('Chưa tải được tin nhắn.')} onRetry={() => void messages.refetch()} />
            )}
            {!messages.isPending && !messages.isError && items.length === 0 && (
              <YStack
                minHeight={Math.max(0, slot.height - 16)}
                flexShrink={0}
                justifyContent="center"
                alignItems="center"
                gap={8}
              >
                {slot.height >= 152 && <ServiceStateIllustration kind="request" compact />}
                <Text muted textAlign="center">
                  {channelActive && assigned
                    ? t('Bạn có thể trao đổi thêm với nhân viên tại đây.')
                    : t('Chưa có tin nhắn.')}
                </Text>
              </YStack>
            )}
            {items.map((item) => {
              const own = Boolean(item.senderReservationId);
              return (
                <YStack key={item.id} flexShrink={0}>
                  <YStack minWidth={0} flexShrink={0} alignItems={own ? 'flex-end' : 'flex-start'}>
                    <MessageBubble
                      presentation="guest"
                      own={own}
                      sender={sender(item)}
                      time={formatTime(item.createdAt, locale)}
                      compact
                      media={item.attachments.length > 0 && !item.body}
                    >
                      {item.body && <ChatMessageText>{item.body}</ChatMessageText>}
                      <YStack
                        width={
                          item.attachments.length > 1 ? Math.min(240, Math.max(120, slot.width * 0.9 - 20)) : undefined
                        }
                        maxWidth={Math.min(240, Math.max(120, slot.width * 0.9 - 20))}
                        gap={4}
                        style={
                          item.attachments.length > 1 &&
                          item.attachments.every((file) => file.mediaType.startsWith('image/'))
                            ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4 }
                            : undefined
                        }
                      >
                        {item.attachments.map((attachment) => (
                          <AttachmentPreview
                            key={attachment.id}
                            channelId={channelId}
                            messageId={item.id}
                            attachmentId={attachment.id}
                            filename={attachment.originalFilename ?? attachment.mediaType}
                            mediaType={attachment.mediaType}
                            height={item.attachments.length > 1 ? 116 : 220}
                            presentation="chat"
                            tile={item.attachments.length > 1}
                            compact
                            active={visible}
                            loadAttachment={loadAttachment}
                            downloadAttachment={downloadAttachment}
                          />
                        ))}
                      </YStack>
                    </MessageBubble>
                  </YStack>
                </YStack>
              );
            })}
          </ScrollView>
        </YStack>
        {fileIssue && (
          <Text role="alert" fontSize={12} lineHeight={16} color="$actionDanger">
            {t(fileIssue)}
          </Text>
        )}
      </YStack>
      {channelActive && !assigned && (
        <YStack padding={16} gap={4} backgroundColor="$subtle">
          <Text fontWeight="600" color="$actionTextThemed">
            {t('Chờ nhân viên nhận yêu cầu…')}
          </Text>
          <Text fontSize={13} lineHeight={18} muted>
            {t('Bạn có thể nhắn tin khi có nhân viên phụ trách.')}
          </Text>
        </YStack>
      )}
      {channelActive && assigned && (
        <MessageComposer
          presentation="guest"
          inputHeight={48}
          placeholder={t('Tin nhắn')}
          value={draft.body}
          disabled={pending || !assigned}
          loading={pending}
          empty={!(draft.body.trim() || draft.files.length)}
          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
          hint={t('Ảnh/video · Tối đa 10 tệp, 25 MB/tệp')}
          attachments={previews}
          onPreview={(index) => {
            setDraftFile(index);
            setDraftPreview(true);
          }}
          onChange={(body) => {
            changeDraft({ ...draftRef.current, body, clientMessageId: null });
            resetFailure();
          }}
          onFiles={(selected) => {
            const added = filesFromInput(selected);
            if (!added.length) return;
            const files = [...draftRef.current.files, ...added];
            try {
              validateMessageFiles(files);
            } catch (error) {
              const reason = error instanceof Error ? error.message : '';
              setFileIssue(
                reason === 'Supply 1 to 10 message attachments'
                  ? 'Chỉ được chọn tối đa 10 tệp.'
                  : reason === 'Unsupported message media type'
                    ? 'Chọn tệp JPG, PNG, WebP, MP4, WebM hoặc MOV.'
                    : 'Tệp không được rỗng và phải nhỏ hơn hoặc bằng 25 MB.',
              );
              return;
            }
            changeDraft({ ...draftRef.current, files, clientMessageId: null });
            setFileIssue(null);
            resetFailure();
          }}
          onRemove={(removedIndex) => {
            changeDraft({
              ...draftRef.current,
              files: draftRef.current.files.filter((_, index) => index !== removedIndex),
              clientMessageId: null,
            });
            setFileIssue(null);
            resetFailure();
          }}
          onSend={() => {
            if (!channelActive || !assigned || pending) return;
            const current = draftRef.current;
            const clientMessageId = current.clientMessageId ?? createMessageId();
            changeDraft({ ...current, clientMessageId });
            onChatPendingChange?.(true);
            if (current.files.length)
              media.mutate(
                { clientMessageId, body: current.body.trim() || null, files: current.files },
                { onSuccess: sent },
              );
            else text.mutate({ clientMessageId, body: current.body }, { onSuccess: sent });
          }}
        />
      )}
      {visible && draftPreview && preview?.url && (
        <MediaViewer
          name={preview.name}
          url={preview.url}
          kind={preview.mediaType.startsWith('image/') ? 'image' : 'video'}
          closeLabel={t('Đóng xem trước')}
          downloadLabel={t('Tải xuống')}
          zoomInLabel={t('Phóng to')}
          zoomOutLabel={t('Thu nhỏ')}
          onClose={() => setDraftPreview(false)}
        />
      )}
    </YStack>
  );
}
