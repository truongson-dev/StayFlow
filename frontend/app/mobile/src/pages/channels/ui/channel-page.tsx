import { ContentDialog, useDialogChoice } from '@di/ui/option-dialog.native';
import {
  ToastNotice,
  useApplicationColor,
  LoadFailedState,
  EmptyState,
  MessageSquareText,
} from '../../../shared/mobile-ui';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  Card,
  CompactChatMessage,
  CompactChatBubble,
  CompactChatDate,
  MobileChatText,
  MobileChatComposer,
  MobileChatAttachments,
  mobileChatLayout,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
  MobileSubHeader,
  MediaSourceActions,
} from '../../../shared/mobile-ui';
import {
  messageMediaPolicy,
  getMessageSenderLabel,
  targetMessageQueryOptions,
  channelQueryOptions,
  isInternalChannel,
  messageAttachmentPath,
  latestMessagesQueryOptions,
  messagesQueryOptions,
  type Message,
} from '@repo/entities/conversation';
import {
  sendMessageMutationOptions,
  appendMessageMedia,
  selectedMessageFiles,
  removeMessageMedia,
  type MessageMediaSelection,
  type SendMessageDependencies,
} from '@repo/features/send-message';
import { editMessageMutationOptions } from '@repo/features/edit-message';
import { voiceControlMutationOptions } from '@repo/features/control-voice-channel';
import { voiceParticipantsQueryOptions } from '@repo/entities/voice-session';
import type { FileInput, MediaPickerSource } from '@repo/shared/platform';
import { VoiceControls, VoiceJoiningNotice, type ChannelVoice } from '../../../widgets/voice-controls';
import { AttachmentImage } from '../../../widgets/attachment-image';
import { VideoAttachment as AttachmentVideo } from '@di/ui/video-attachment.native';
import { useAppForeground, useMobileText } from '../../../shared/lib';
import { createBottomPin } from '../lib/bottom-pin';

const noSubscription = () => () => undefined;
const idleVoice = () => 'idle' as const;

export function ChannelPage({
  dependencies,
  staffId,
  canSend,
  canEdit,
  canVoice,
  sendingEnabled = true,
  voice,
  onPickMedia,
  onReleaseMedia,
  apiBaseUrl,
  imageHeaders,
  header,
  beforeComposer,
  taskConversation = false,
  onBack,
  onLeft,
  voiceError,
  onRetryVoice,
  onSelectChannel,
  targetMessageId,
}: {
  dependencies: SendMessageDependencies;
  staffId: string;
  canSend: boolean;
  canEdit: boolean;
  canVoice: boolean;
  sendingEnabled?: boolean;
  voice?: ChannelVoice;
  onPickMedia: (source: MediaPickerSource, selectionLimit: number) => Promise<FileInput[]>;
  onReleaseMedia: (files: readonly FileInput[]) => void;
  apiBaseUrl: string;
  imageHeaders: Record<string, string>;
  header?: ReactNode;
  beforeComposer?: ReactNode;
  taskConversation?: boolean;
  onBack?: () => void;
  /** The user left the channel's voice from this screen, which closes it. */
  onLeft?: () => void;
  /** The channel's voice resources could not be given back after a resume, and the way to ask again. */
  voiceError?: unknown;
  onRetryVoice?: () => void;
  onSelectChannel?: () => void;
  targetMessageId?: string;
}) {
  const cardSurface = useApplicationColor('surfaceWhiteThemed');
  const { t, errorText, formatDate, formatClock, formatDateTime, hotelDay } = useMobileText();
  const { client, sessionScope, accommodationId, channelId, queryClient } = dependencies;
  const channel = useQuery(channelQueryOptions(client, sessionScope, accommodationId, channelId));
  const targetMessage = useQuery({
    ...targetMessageQueryOptions(client, sessionScope, accommodationId, channelId, targetMessageId ?? ''),
    enabled: channel.isSuccess && Boolean(targetMessageId),
  });
  const foreground = useAppForeground();
  const voicePhase = useSyncExternalStore(
    voice?.store.subscribe ?? noSubscription,
    voice ? () => voice.store.getState().phase : idleVoice,
  );
  // The permission sheet waits for the user, not for a connection: only a join in progress is "joining".
  const joiningVoice = voicePhase === 'joining';
  const rosterVisible =
    foreground && !taskConversation && Boolean(voice) && channel.data !== undefined && isInternalChannel(channel.data);
  const participants = useQuery({
    ...voiceParticipantsQueryOptions(client, sessionScope, accommodationId, channelId),
    enabled: rosterVisible,
    refetchInterval: rosterVisible ? 5000 : false,
    refetchIntervalInBackground: false,
  });
  const openVoice = useMutation(voiceControlMutationOptions(dependencies).open);
  const [history, setHistory] = useState(false);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const scroll = useRef<ScrollView>(null);
  // A channel opens at its newest message; a task chat or a notification target opens at its top (R7-android-04).
  const [bottomPin] = useState(() => createBottomPin(!taskConversation && !targetMessageId));
  const latest = useQuery({
    ...latestMessagesQueryOptions(client, queryClient, sessionScope, accommodationId, channelId),
    enabled: channel.isSuccess && !history,
  });
  const older = useQuery({
    ...messagesQueryOptions(client, sessionScope, accommodationId, channelId, {
      afterId: cursors[cursors.length - 1],
      limit: 50,
    }),
    enabled: channel.isSuccess && history,
  });
  const messages = history ? older.data : latest.data?.items;
  const fetching = history ? older : latest;
  const [body, setBody] = useState('');
  const [selection, setSelection] = useState<MessageMediaSelection[]>([]);
  // Own picker resources as soon as they arrive, even before React commits the preview row.
  const retainedMedia = useRef({ files: new Set<FileInput>(), release: onReleaseMedia });
  useEffect(() => {
    const retained = new Set(selection.map(({ file }) => file));
    const current = retainedMedia.current;
    const removed = [...current.files].filter((file) => !retained.has(file));
    current.release(removed);
    removed.forEach((file) => current.files.delete(file));
    current.release = onReleaseMedia;
  }, [selection, onReleaseMedia]);
  useEffect(
    () => () => {
      const current = retainedMedia.current;
      current.release([...current.files]);
      current.files.clear();
    },
    [],
  );
  const files = useMemo(() => selectedMessageFiles(selection), [selection]);
  const atLimit = files.length >= messageMediaPolicy.maxAttachments;
  const [editing, setEditing] = useState<Message | null>(null);
  const pickerLock = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [picking, setPicking] = useState(false);
  const [pickerError, setPickerError] = useState<unknown>(null);
  const staged = useRef<{ id: string; body: string; files: FileInput[] } | null>(null);
  const options = sendMessageMutationOptions({ ...dependencies, timeoutMs: 120_000 });
  const text = useMutation({ ...options.text, gcTime: 0 });
  const media = useMutation({ ...options.media, gcTime: 0 });
  const edit = useMutation({ ...editMessageMutationOptions(dependencies), gcTime: 0 });
  const busy = text.isPending || media.isPending || edit.isPending || picking;
  const writable = channel.data?.active && (editing ? canEdit : canSend);
  function sent() {
    setBody('');
    setSelection([]);
    staged.current = null;
    text.reset();
    media.reset();
    bottomPin.pin();
    setHistory(false);
  }
  function send() {
    if (busy || !writable || !sendingEnabled) return;
    if (editing) {
      edit.mutate(
        { messageId: editing.id, body: body.trim() || null },
        {
          onSuccess: () => {
            setEditing(null);
            setBody('');
            edit.reset();
          },
        },
      );
      return;
    }
    if (
      !staged.current ||
      staged.current.body !== body ||
      staged.current.files.length !== files.length ||
      staged.current.files.some((file, index) => file !== files[index])
    ) {
      staged.current = { id: `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, body, files };
    }
    const clientMessageId = staged.current.id;
    if (files.length) media.mutate({ clientMessageId, body: body.trim() || null, files }, { onSuccess: sent });
    else text.mutate({ clientMessageId, body }, { onSuccess: sent });
  }
  async function pick(source: MediaPickerSource) {
    if (busy || pickerLock.current || !writable || atLimit) return;
    pickerLock.current = true;
    setPicking(true);
    setPickerError(null);
    try {
      const next = await onPickMedia(source, messageMediaPolicy.maxAttachments - files.length);
      if (active.current) {
        next.forEach((file) => retainedMedia.current.files.add(file));
        if (next.length) setSelection((current) => appendMessageMedia(current, next));
      } else {
        onReleaseMedia(next);
      }
    } catch (error) {
      if (active.current) setPickerError(error);
    } finally {
      pickerLock.current = false;
      if (active.current) setPicking(false);
    }
  }
  // The source picked in the dialog opens its native sheet only after the dialog has closed (iOS drops it otherwise).
  const mediaDialog = useDialogChoice<MediaPickerSource>((source) => {
    void pick(source);
  });
  // Send stays disabled only while there is nothing to send (owner Q2); an over-long body is refused on send.
  const empty = editing ? !body.trim() && !editing.attachments.length : !files.length && !body.trim();
  function startEditing(message: Message) {
    if (busy || !canEdit || !channel.data?.active || message.senderStaffId !== staffId) return;
    setEditing(message);
    setBody(message.body ?? '');
    setSelection([]);
    staged.current = null;
  }
  const shown = channel.data;
  const internalChannel = !taskConversation && shown !== undefined && isInternalChannel(shown);
  // Without its voice resources the channel has no header: say why, with the way to ask again.
  const voiceUnavailable = internalChannel && !voice && Boolean(voiceError);
  return (
    <Stack flex={1} minHeight={0} gap={taskConversation ? 8 : 0}>
      {internalChannel && voice && (
        <VoiceControls
          voice={voice}
          channelName={shown.name}
          onBack={onBack}
          onLeft={onLeft}
          onOpenVoice={canVoice && shown.active && !shown.voiceOpen ? () => openVoice.mutate() : undefined}
          opening={openVoice.isPending}
          onSelectChannel={onSelectChannel}
          participants={participants.isError ? undefined : participants.data}
          participantsPending={participants.isLoading}
          participantsError={participants.error}
          onRefreshParticipants={() => {
            void participants.refetch();
          }}
          enabled={canVoice && shown.active && shown.voiceOpen}
          disabledReason={
            !canVoice
              ? t('Bạn chưa có quyền sử dụng bộ đàm.')
              : !shown.active
                ? t('Kênh đã được lưu trữ.')
                : t('Bộ đàm của kênh đang đóng.')
          }
        />
      )}
      {openVoice.isError && (
        <ToastNotice tone="error" eventKey={openVoice.error}>
          {errorText(openVoice.error)}
        </ToastNotice>
      )}
      {!taskConversation && shown && !internalChannel && (
        <Stack paddingHorizontal={14}>
          <MobileSubHeader title={shown.name} onBack={onBack} />
        </Stack>
      )}
      {voiceUnavailable && onBack && (
        <Stack paddingHorizontal={14}>
          <MobileSubHeader onBack={onBack} />
        </Stack>
      )}
      {voiceUnavailable && (
        <ToastNotice
          tone="error"
          eventKey={voiceError}
          action={onRetryVoice ? { label: t('Thử lại'), onPress: onRetryVoice } : undefined}
        >
          {errorText(voiceError)}
        </ToastNotice>
      )}
      {!taskConversation && !channel.data && onBack && (
        <Stack paddingHorizontal={14}>
          <MobileSubHeader onBack={onBack} />
        </Stack>
      )}
      {!taskConversation && channel.isError && (
        <ToastNotice
          tone="error"
          eventKey={channel.error}
          action={{
            label: t('Tải lại kênh'),
            onPress: () => {
              void channel.refetch();
            },
          }}
        >
          {errorText(channel.error)}
        </ToastNotice>
      )}
      {!taskConversation && channel.isError && !channel.data && (
        <LoadFailedState message={t('Chưa tải được kênh.')} onRetry={() => void channel.refetch()} />
      )}
      <ScrollView
        ref={scroll}
        style={{
          flex: 1,
          backgroundColor: taskConversation ? undefined : cardSurface,
        }}
        contentContainerStyle={{
          flexGrow: 1,
          padding: taskConversation ? 0 : mobileChatLayout.gutter,
          gap: mobileChatLayout.messageGap,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          !taskConversation ? (
            <RefreshControl
              refreshing={channel.isRefetching || fetching.isRefetching}
              onRefresh={() => {
                if (!busy) {
                  void channel.refetch();
                  void fetching.refetch();
                }
              }}
            />
          ) : undefined
        }
        onScroll={(event) => {
          bottomPin.scrolled(event.nativeEvent);
        }}
        scrollEventThrottle={100}
        onContentSizeChange={() => {
          if (!history && bottomPin.contentChanged((messages?.length ?? 0) > 0)) {
            scroll.current?.scrollToEnd({ animated: false });
          }
        }}
      >
        {header}
        {targetMessageId && (
          <Card padding={10} gap={8} borderColor="$primary">
            <Text fontWeight="600">{t('Tin nhắn từ thông báo')}</Text>
            {targetMessage.isPending ? (
              <LoadingSkeleton variant="chat" />
            ) : targetMessage.isError ? (
              <>
                <ToastNotice
                  tone="error"
                  eventKey={targetMessage.error}
                  action={{
                    label: t('Thử lại'),
                    onPress: () => {
                      void targetMessage.refetch();
                    },
                  }}
                >
                  {errorText(targetMessage.error)}
                </ToastNotice>
                <LoadFailedState message={t('Chưa tải được tin nhắn.')} onRetry={() => void targetMessage.refetch()} />
              </>
            ) : !targetMessage.data ? (
              <Text>{t('Tin nhắn không còn khả dụng.')}</Text>
            ) : (
              <>
                <Text>{targetMessage.data.body ?? t('Tin nhắn đính kèm')}</Text>
                {targetMessage.data.attachments.map((attachment) => (
                  <Stack key={attachment.id} gap={6}>
                    {attachment.mediaType.startsWith('image/') && (
                      <AttachmentImage
                        autoLoad
                        name={attachment.originalFilename ?? t('Ảnh tin nhắn')}
                        source={{
                          uri: `${apiBaseUrl}${messageAttachmentPath(accommodationId, channelId, targetMessage.data!.id, attachment.id)}`,
                          headers: imageHeaders,
                        }}
                      />
                    )}
                    {attachment.mediaType.startsWith('video/') && (
                      <AttachmentVideo
                        autoLoad
                        name={attachment.originalFilename ?? t('Video tin nhắn')}
                        source={{
                          uri: `${apiBaseUrl}${messageAttachmentPath(accommodationId, channelId, targetMessage.data!.id, attachment.id)}`,
                          headers: imageHeaders,
                        }}
                      />
                    )}
                  </Stack>
                ))}
                <Text fontSize={12} color="$muted">
                  {formatDateTime(targetMessage.data.createdAt)}
                </Text>
              </>
            )}
          </Card>
        )}
        <Stack
          flexGrow={1}
          justifyContent={joiningVoice && messages?.length === 0 ? 'center' : undefined}
          paddingHorizontal={taskConversation ? mobileChatLayout.gutter : 0}
          gap={mobileChatLayout.messageGap}
        >
          {joiningVoice && <VoiceJoiningNotice />}
          {/* An empty channel has nothing earlier to page to (R6-19). */}
          {(history || (messages?.length ?? 0) > 0) && (
            <Button
              intent="ghost"
              disabled={busy}
              onPress={() => {
                setHistory((value) => !value);
                setCursors([undefined]);
              }}
            >
              {history ? t('Tin mới nhất') : t('Xem tin nhắn trước')}
            </Button>
          )}
          {(channel.isPending || fetching.isPending) && <LoadingSkeleton variant="chat" />}
          {fetching.isError && (
            <ToastNotice tone="error" eventKey={fetching.error}>
              {errorText(fetching.error)}
            </ToastNotice>
          )}
          {fetching.isError && !fetching.data && (
            <LoadFailedState message={t('Chưa tải được tin nhắn.')} onRetry={() => void fetching.refetch()} />
          )}
          {messages?.length === 0 && !joiningVoice && (
            <EmptyState icon={<MessageSquareText size={28} color="$primary" />} message={t('Chưa có tin nhắn.')} />
          )}
          {messages?.map((message, index) => (
            <Stack key={message.id} gap={14}>
              {(index === 0 || hotelDay(messages[index - 1]!.createdAt) !== hotelDay(message.createdAt)) && (
                <CompactChatDate plain label={formatDate(message.createdAt)} />
              )}
              <CompactChatMessage
                own={message.senderStaffId === staffId || message.senderOwnerId === staffId}
                sender={getMessageSenderLabel(message, staffId, {
                  self: t('Bạn'),
                  guest: t('Khách lưu trú'),
                  staff: t('Nhân viên'),
                })}
                time={formatClock(message.createdAt)}
              >
                <Pressable
                  disabled={busy || !canEdit || !channel.data?.active || message.senderStaffId !== staffId}
                  onLongPress={() => startEditing(message)}
                  accessibilityHint={t('Nhấn giữ để sửa tin nhắn')}
                  accessibilityActions={[{ name: 'edit', label: t('Sửa tin nhắn') }]}
                  onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === 'edit') startEditing(message);
                  }}
                  style={{ maxWidth: '90%', width: message.attachments.length ? '90%' : undefined }}
                >
                  <Stack gap={4}>
                    {message.body && (
                      <CompactChatBubble own={message.senderStaffId === staffId || message.senderOwnerId === staffId}>
                        <MobileChatText>{message.body}</MobileChatText>
                      </CompactChatBubble>
                    )}
                    {message.attachments.map((attachment) => (
                      <Stack key={attachment.id} gap={4}>
                        {taskConversation &&
                          (attachment.mediaType.startsWith('image/') || attachment.mediaType.startsWith('video/')) && (
                            <Text fontSize={12} color="$mobileMessageMeta">
                              {attachment.originalFilename ?? t('Tệp đính kèm')}
                            </Text>
                          )}
                        {attachment.mediaType.startsWith('image/') ? (
                          <AttachmentImage
                            autoLoad
                            name={attachment.originalFilename ?? t('Ảnh tin nhắn')}
                            source={{
                              uri: `${apiBaseUrl}${messageAttachmentPath(accommodationId, channelId, message.id, attachment.id)}`,
                              headers: imageHeaders,
                            }}
                          />
                        ) : attachment.mediaType.startsWith('video/') ? (
                          <AttachmentVideo
                            autoLoad
                            name={attachment.originalFilename ?? t('Video tin nhắn')}
                            source={{
                              uri: `${apiBaseUrl}${messageAttachmentPath(accommodationId, channelId, message.id, attachment.id)}`,
                              headers: imageHeaders,
                            }}
                          />
                        ) : (
                          <Text fontSize={14} color="$mobileTextPrimary">
                            {attachment.originalFilename ?? t('Tệp đính kèm')}
                          </Text>
                        )}
                      </Stack>
                    ))}
                  </Stack>
                </Pressable>
                {(taskConversation || message.attachments.length > 0) &&
                  canEdit &&
                  channel.data?.active &&
                  message.senderStaffId === staffId && (
                    <Button intent="ghost" disabled={busy} onPress={() => startEditing(message)}>
                      {t('Sửa tin nhắn')}
                    </Button>
                  )}
              </CompactChatMessage>
            </Stack>
          ))}
          {history && (
            <XStack gap={8}>
              {cursors.length > 1 && (
                <Button flex={1} intent="outline" onPress={() => setCursors((previous) => previous.slice(0, -1))}>
                  {t('Trang trước')}
                </Button>
              )}
              {older.data?.length === 50 && (
                <Button
                  flex={1}
                  intent="outline"
                  disabled={older.isFetching}
                  onPress={() => {
                    const last = older.data?.at(-1)?.id;
                    if (last) setCursors((previous) => [...previous, last]);
                  }}
                >
                  {t('Tin tiếp theo')}
                </Button>
              )}
            </XStack>
          )}
        </Stack>
      </ScrollView>
      {beforeComposer && <Stack paddingHorizontal={12}>{beforeComposer}</Stack>}
      <MobileChatComposer
        value={body}
        onChangeText={setBody}
        onSend={send}
        onAttach={editing ? undefined : () => mediaDialog.open()}
        attachDisabled={atLimit}
        disabled={busy}
        sending={busy}
        empty={empty}
        sendDisabled={!sendingEnabled}
        editable={writable}
        readOnlyMessage={
          channel.data
            ? channel.data.active
              ? t('Bạn chỉ có quyền đọc trong kênh này.')
              : t('Kênh đã lưu trữ. Bạn có thể xem lại tin nhắn.')
            : undefined
        }
        placeholder={taskConversation ? t('Nhập tin nhắn…') : t('Nhắn cho kênh…')}
        labels={{
          input: t('Nội dung tin nhắn'),
          attach: t('Thêm ảnh hoặc video'),
          send: editing ? t('Lưu thay đổi') : text.isError || media.isError ? t('Thử gửi lại') : t('Gửi'),
        }}
      >
        {Boolean(text.error || media.error || edit.error || pickerError) && (
          <ToastNotice tone="error" eventKey={text.error ?? media.error ?? edit.error}>
            {errorText(pickerError ?? text.error ?? media.error ?? edit.error)}
          </ToastNotice>
        )}
        {editing && (
          <XStack alignItems="center" gap={8}>
            <Text flex={1}>{t('Đang sửa tin nhắn')}</Text>
            <Button
              intent="ghost"
              disabled={busy}
              onPress={() => {
                setEditing(null);
                setBody('');
                edit.reset();
              }}
            >
              {t('Hủy sửa')}
            </Button>
          </XStack>
        )}
        {selection.length > 0 && (
          <>
            <Text fontSize={12} color="$muted">
              {atLimit
                ? t('Tối đa {0} tệp mỗi tin nhắn.', messageMediaPolicy.maxAttachments)
                : t(
                    '{0}/{1} tệp · Tối đa {2} MiB mỗi tệp',
                    files.length,
                    messageMediaPolicy.maxAttachments,
                    messageMediaPolicy.maxBytes / 1024 / 1024,
                  )}
            </Text>
            <MobileChatAttachments
              disabled={busy}
              items={selection.map(({ file, problem }) => ({
                name: file.name,
                detail: file.mediaType.startsWith('video/')
                  ? t('Video')
                  : file.mediaType.startsWith('image/')
                    ? t('Ảnh')
                    : t('Tệp đính kèm'),
                removeLabel: t('Bỏ tệp'),
                removeAccessibilityLabel: t('Bỏ tệp {0}', file.name),
                error:
                  problem === 'limit'
                    ? t('Tối đa {0} tệp mỗi tin nhắn.', messageMediaPolicy.maxAttachments)
                    : problem === 'size'
                      ? t('Tệp phải có dữ liệu và không vượt quá {0} MiB.', messageMediaPolicy.maxBytes / 1024 / 1024)
                      : problem === 'type'
                        ? t('Chỉ nhận ảnh JPG, PNG, WebP hoặc video MP4, WebM, MOV.')
                        : undefined,
                preview:
                  !problem && file.kind === 'uri' ? (
                    file.mediaType.startsWith('video/') ? (
                      <AttachmentVideo
                        key={file.uri}
                        autoLoad
                        thumbnail
                        compact
                        name={file.name}
                        source={{ uri: file.uri }}
                      />
                    ) : (
                      <AttachmentImage key={file.uri} autoLoad thumbnail name={file.name} source={{ uri: file.uri }} />
                    )
                  ) : undefined,
              }))}
              onRemove={(index) => {
                setSelection((current) => removeMessageMedia(current, index));
              }}
            />
          </>
        )}
        <ContentDialog title={t('Thêm ảnh hoặc video')} {...mediaDialog.dialog}>
          <MediaSourceActions
            disabled={busy}
            onPhoto={() => mediaDialog.choose('camera-photo')}
            onVideo={() => mediaDialog.choose('camera-video')}
            onLibrary={() => mediaDialog.choose('library')}
          />
          <Text fontSize={12} color="$muted">
            {t(
              'Tối đa {0} tệp, {1} MiB mỗi tệp. Xem trước rồi nhấn gửi.',
              messageMediaPolicy.maxAttachments,
              messageMediaPolicy.maxBytes / 1024 / 1024,
            )}
          </Text>
        </ContentDialog>
      </MobileChatComposer>
    </Stack>
  );
}
