import {
  formatStayDay,
  formatStayClock,
  translateUi,
  useNavigationState,
  useUiLanguage,
  type NavigationReporter,
} from '@/shared/lib';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  LoadFailedState,
  ContentActionCard,
  CompactChatMessage,
  CompactChatBubble,
  CompactChatDate,
  ChatMessageText,
  ScrollView,
  Text,
  YStack,
} from '@di/ui';
import { MediaViewer } from '@di/ui/media-viewer.web';
import { MessageComposer } from '@di/ui/message-composer.web';
import {
  getMessageSenderLabel,
  messageHistoryQueryOptions,
  channelMembershipQueryOptions,
  type Message,
  validateMessageFiles,
} from '@repo/entities/conversation';
import {
  sendMessageMutationOptions,
  sendTextMessageSchema,
  sendMediaMessageSchema,
  type SendMessageDependencies,
} from '@repo/features/send-message';
import { accommodationQueryOptions, accommodationTimeZone } from '@repo/entities/property';
import { browserFileInput } from '@/shared/platform';

import { useReadChannelNotifications } from '@repo/features/read-notification';
import { joinChannelMutationOptions, leaveChannelMutationOptions } from '@repo/features/manage-channel-membership';
import { downloadAttachment } from '@repo/features/download-attachment';
export function ChannelChat({
  dependencies: d,
  actorId,
  canSend,
  onNavigationState,
  messageId,
  active = true,
  managedMembership = false,
  messenger = false,
  acknowledgeMessages = false,
}: {
  dependencies: SendMessageDependencies;
  actorId: string;
  canSend: boolean;
  onNavigationState: NavigationReporter;
  messageId?: string;
  active?: boolean;
  /** Private workflow conversations are assigned by the server, not joined or left manually. */
  managedMembership?: boolean;
  messenger?: boolean;
  acknowledgeMessages?: boolean;
}) {
  useUiLanguage();
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);
  const [draftPreview, setDraftPreview] = useState<number | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const followLatest = useRef(true);
  const [previews, setPreviews] = useState<{ name: string; mediaType: string; url: string }[]>([]);
  useEffect(() => {
    const next = files.map((file) => ({ name: file.name, mediaType: file.type, url: URL.createObjectURL(file) }));
    setPreviews(next);
    return () => next.forEach((file) => URL.revokeObjectURL(file.url));
  }, [files]);
  const retry = useRef<{ body: string; clientMessageId: string; files: File[] } | null>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId), enabled: false }).data,
  );
  const membership = useQuery({
    ...channelMembershipQueryOptions(d.client, d.sessionScope, d.accommodationId, d.channelId),
    enabled: !managedMembership,
  });
  const join = useMutation(joinChannelMutationOptions(d));
  const leave = useMutation(leaveChannelMutationOptions(d));
  const messages = useQuery({ ...messageHistoryQueryOptions(d), refetchInterval: 15_000 });

  useReadChannelNotifications(d, d.channelId, acknowledgeMessages && messages.isSuccess, messages.data?.at(-1)?.id);
  const target = useRef<HTMLElement | null>(null);
  const focusedMessage = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (messageId && messages.data && target.current && focusedMessage.current !== messageId) {
      target.current.scrollIntoView({ block: 'center' });
      focusedMessage.current = messageId;
    }
  }, [messageId, messages.data]);
  const options = sendMessageMutationOptions(d);
  const send = useMutation(options.text);
  const media = useMutation(options.media);
  const pending = send.isPending || media.isPending;
  let fileError: string | null = null;
  if (files.length) {
    try {
      validateMessageFiles(files.map(browserFileInput));
    } catch {
      fileError = translateUi('Chọn tối đa 10 tệp ảnh hoặc video, mỗi tệp không rỗng và tối đa 25 MB.');
    }
  }
  useNavigationState(Boolean(body || files.length), pending, onNavigationState);
  async function submit() {
    if (!canSend || lock.current || fileError || (!body.trim() && !files.length)) return;
    const input =
      retry.current?.body === body.trim() && retry.current.files === files
        ? retry.current
        : { body: body.trim(), clientMessageId: crypto.randomUUID(), files };
    if (!(files.length ? sendMediaMessageSchema : sendTextMessageSchema).safeParse(input).success) return;
    retry.current = input;
    lock.current = true;
    try {
      if (files.length)
        await media.mutateAsync({
          body: input.body || null,
          clientMessageId: input.clientMessageId,
          files: files.map(browserFileInput),
        });
      else await send.mutateAsync({ body: input.body, clientMessageId: input.clientMessageId });
      if (mounted.current) {
        followLatest.current = true;
        setBody('');
        setFiles([]);
        if (fileInput.current) fileInput.current.value = '';
        setSent(true);
        retry.current = null;
      }
    } catch {
      /* OperationError keeps the draft available for an explicit retry. */
    } finally {
      lock.current = false;
    }
  }
  const composer = (
    <MessageComposer
      presentation="compact"
      placeholder={translateUi('Tin nhắn')}
      value={body}
      disabled={pending}
      loading={pending}
      empty={!body.trim() && !files.length}
      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
      hint={translateUi('Ảnh / video (tối đa 10 tệp, 25 MB mỗi tệp)')}
      labels={{
        input: translateUi('Tin nhắn'),
        attach: translateUi('Thêm ảnh / video'),
        send: translateUi('Gửi tin nhắn'),
        sending: translateUi('Đang gửi…'),
        remove: (name) => translateUi('Bỏ tệp {0}', name),
      }}
      attachments={previews}
      onPreview={messenger ? setDraftPreview : undefined}
      onChange={(value) => {
        setBody(value);
        setSent(false);
        send.reset();
        media.reset();
      }}
      onFiles={(selected) => {
        // The shared picker resets its live FileList after this callback.
        const added = Array.from(selected ?? []);
        if (added.length) setFiles((previous) => [...previous, ...added]);
      }}
      onRemove={(index) => setFiles((previous) => previous.filter((_, position) => position !== index))}
      onSend={() => void submit()}
    />
  );
  if (messenger)
    return (
      <YStack flex={1} minHeight={0}>
        {draftPreview !== null && previews[draftPreview] && (
          <MediaViewer
            name={previews[draftPreview].name}
            url={previews[draftPreview].url}
            kind={previews[draftPreview].mediaType.startsWith('image/') ? 'image' : 'video'}
            closeLabel={translateUi('Đóng tệp')}
            downloadLabel={translateUi('Tải tệp')}
            zoomInLabel={translateUi('Phóng to ảnh')}
            zoomOutLabel={translateUi('Thu nhỏ ảnh')}
            onClose={() => setDraftPreview(null)}
          />
        )}
        <ScrollView
          ref={scrollRef}
          flex={1}
          minHeight={0}
          role="log"
          aria-label={translateUi('Tin nhắn')}
          onScroll={({ nativeEvent }) => {
            followLatest.current =
              nativeEvent.contentSize.height - nativeEvent.contentOffset.y - nativeEvent.layoutMeasurement.height < 64;
          }}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (followLatest.current) scrollRef.current?.scrollToEnd({ animated: false });
          }}
          contentContainerStyle={{ gap: 12, padding: 8, flexGrow: 0, flexShrink: 0 }}
        >
          {messages.isPending && <Text role="status">{translateUi('Đang tải tin nhắn…')}</Text>}
          {messages.isError && (
            <LoadFailedState message={translateUi('Chưa tải được tin nhắn.')} onRetry={() => void messages.refetch()} />
          )}
          {messages.isSuccess && messages.data.length === 0 && <Text muted>{translateUi('Chưa có tin nhắn.')}</Text>}
          {messages.data?.map((message, index) => (
            <YStack key={message.id} gap={12} flexShrink={0}>
              {(index === 0 ||
                formatStayDay(messages.data[index - 1]!.createdAt, timeZone) !==
                  formatStayDay(message.createdAt, timeZone)) && (
                <CompactChatDate label={formatStayDay(message.createdAt, timeZone)} plain />
              )}
              <ChannelMessage message={message} actorId={actorId} dependencies={d} timeZone={timeZone} preview />
            </YStack>
          ))}
        </ScrollView>
        {(send.isError || media.isError) && (
          <Text role="alert" color="$actionDanger">
            {translateUi('Không gửi được tin nhắn. Bản nháp được giữ để thử lại.')}
          </Text>
        )}
        {fileError && (
          <Text role="alert" color="$actionDanger">
            {fileError}
          </Text>
        )}
        {canSend ? (
          composer
        ) : (
          <YStack gap={8} padding={8}>
            <Text muted>{translateUi('Cuộc trao đổi chỉ cho phép đọc.')}</Text>
            {Boolean(body || files.length) && (
              <>
                <Text fontWeight="700">{translateUi('Tin nhắn chưa gửi')}</Text>
                <Text selectable>{body}</Text>
                {files.map((file, index) => (
                  <Text key={index}>{file.name}</Text>
                ))}
                <Button
                  intent="danger"
                  onPress={() => {
                    setBody('');
                    setFiles([]);
                    retry.current = null;
                  }}
                >
                  {translateUi('Bỏ bản nháp tin nhắn')}
                </Button>
              </>
            )}
          </YStack>
        )}
      </YStack>
    );
  return (
    <YStack gap="$sm">
      {!managedMembership && membership.isPending && (
        <Text role="status">{translateUi('Đang đọc trạng thái tham gia…')}</Text>
      )}
      {!managedMembership && membership.isError && (
        <ToastNotice
          eventKey={membership.error}
          action={{ label: translateUi('Thử lại'), onPress: () => void membership.refetch() }}
        >
          {translateUi('Thử lại trạng thái tham gia')}
        </ToastNotice>
      )}
      {!managedMembership && membership.isError && !membership.data && (
        <LoadFailedState
          message={translateUi('Chưa tải được trạng thái tham gia.')}
          onRetry={() => void membership.refetch()}
        />
      )}
      {!managedMembership && membership.data && (
        <YStack gap="$xs">
          <Text>
            {membership.data.joined
              ? translateUi('Bạn đang tham gia và nhận thông báo của kênh.')
              : translateUi('Tham gia kênh để nhận thông báo tin nhắn.')}
          </Text>
          <Button
            intent="outline"
            disabled={join.isPending || leave.isPending || (!membership.data.joined && !active)}
            onPress={() => (membership.data.joined ? leave.mutate() : join.mutate())}
          >
            {membership.data.joined ? translateUi('Rời kênh') : translateUi('Tham gia kênh')}
          </Button>
        </YStack>
      )}
      {(join.isError || leave.isError) && (
        <ToastNotice tone="error">
          {translateUi('Không cập nhật được trạng thái tham gia. Vui lòng thử lại.')}
        </ToastNotice>
      )}
      {messages.isPending && <Text role="status">{translateUi('Đang tải tin nhắn…')}</Text>}
      {messages.isError && (
        <ToastNotice
          eventKey={messages.error}
          action={{ label: translateUi('Thử lại'), onPress: () => void messages.refetch() }}
        >
          {translateUi('Không tải được tin nhắn. Thử lại')}
        </ToastNotice>
      )}
      {messages.isError && (
        <LoadFailedState message={translateUi('Chưa tải được tin nhắn.')} onRetry={() => void messages.refetch()} />
      )}
      {messageId && messages.isSuccess && !messages.data.some((item) => item.id === messageId) && (
        <ToastNotice tone="info">{translateUi('Tin nhắn này không còn khả dụng.')}</ToastNotice>
      )}
      {!messages.isError &&
        messages.data?.map((message, index) => (
          <YStack
            key={message.id}
            gap={12}
            ref={
              message.id === messageId
                ? (element) => {
                    target.current = element as HTMLElement | null;
                  }
                : undefined
            }
            aria-label={message.id === messageId ? translateUi('Tin nhắn từ thông báo') : undefined}
          >
            {(index === 0 ||
              formatStayDay(messages.data[index - 1]!.createdAt, timeZone) !==
                formatStayDay(message.createdAt, timeZone)) && (
              <CompactChatDate label={formatStayDay(message.createdAt, timeZone)} plain />
            )}
            <ChannelMessage message={message} actorId={actorId} dependencies={d} timeZone={timeZone} />
          </YStack>
        ))}
      {(send.isError || media.isError) && (
        <ToastNotice tone="error">{translateUi('Không gửi được tin nhắn. Bản nháp được giữ để thử lại.')}</ToastNotice>
      )}
      {canSend ? (
        <YStack gap={8}>
          {fileError && <ToastNotice tone="error">{fileError}</ToastNotice>}
          {composer}
        </YStack>
      ) : (
        <Text muted>{translateUi('Cuộc trao đổi chỉ cho phép đọc.')}</Text>
      )}
      {!canSend && Boolean(body || files.length) && (
        <YStack gap="$sm">
          <Text fontWeight="700">{translateUi('Tin nhắn chưa gửi')}</Text>
          <Text selectable>{body}</Text>
          {files.map((file, index) => (
            <Text key={index}>{file.name}</Text>
          ))}
          <Button
            intent="danger"
            onPress={() => {
              setBody('');
              setFiles([]);
              retry.current = null;
            }}
          >
            {translateUi('Bỏ bản nháp tin nhắn')}
          </Button>
        </YStack>
      )}
      {sent && <ToastNotice tone="success">{translateUi('Đã gửi tin nhắn.')}</ToastNotice>}
    </YStack>
  );
}
function ChannelMessage({
  message,
  actorId,
  dependencies,
  timeZone,
  preview = false,
}: {
  message: Message;
  actorId: string;
  dependencies: SendMessageDependencies;
  timeZone: string;
  preview?: boolean;
}) {
  const own = message.senderStaffId === actorId || message.senderOwnerId === actorId;
  return (
    <CompactChatMessage
      own={own}
      sender={getMessageSenderLabel(message, actorId, {
        self: translateUi('Bạn'),
        guest: translateUi('Khách'),
        staff: translateUi('Nhân viên'),
      })}
      time={formatStayClock(message.createdAt, timeZone)}
    >
      <YStack maxWidth="90%" minWidth={0} gap={4}>
        {message.body && (
          <CompactChatBubble own={own}>
            <ChatMessageText>{message.body}</ChatMessageText>
          </CompactChatBubble>
        )}
        {message.attachments.map((item) => (
          <ChatAttachment
            preview={preview}
            key={item.id}
            dependencies={dependencies}
            messageId={message.id}
            attachment={item}
          />
        ))}
      </YStack>
    </CompactChatMessage>
  );
}

function ChatAttachment({
  preview = false,
  dependencies: d,
  messageId,
  attachment,
}: {
  dependencies: SendMessageDependencies;
  messageId: string;
  attachment: Message['attachments'][number];
  preview?: boolean;
}) {
  useUiLanguage();
  const [expanded, setExpanded] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function open() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(null);
    try {
      const blob = await downloadAttachment(
        d,
        { kind: 'message', channelId: d.channelId, messageId, attachmentId: attachment.id },
        controller.signal,
      );
      if (!controller.signal.aborted) setUrl(URL.createObjectURL(blob));
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause);
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }
  useEffect(() => {
    if (preview) void open();
  }, [preview]);
  if (preview)
    return (
      <YStack gap={8} maxWidth={240}>
        {error != null && (
          <Button intent="outline" onPress={() => void open()}>
            {translateUi('Thử lại')}
          </Button>
        )}
        {!url && pending && <Text role="status">{translateUi('Đang tải…')}</Text>}
        {url && (
          <ContentActionCard
            appearance="plain"
            accessibilityLabel={attachment.originalFilename ?? translateUi('Xem tệp đính kèm')}
            onPress={() => setExpanded(true)}
          >
            {attachment.mediaType.startsWith('image/') ? (
              <img
                src={url}
                alt={attachment.originalFilename ?? translateUi('Ảnh đính kèm')}
                style={{ display: 'block', maxWidth: '100%', maxHeight: 220, borderRadius: 12 }}
              />
            ) : (
              <Text>{attachment.originalFilename ?? translateUi('Xem tệp đính kèm')}</Text>
            )}
          </ContentActionCard>
        )}
        {url && expanded && (
          <MediaViewer
            name={attachment.originalFilename ?? translateUi('Xem tệp đính kèm')}
            url={url}
            kind={attachment.mediaType.startsWith('image/') ? 'image' : 'video'}
            closeLabel={translateUi('Đóng tệp')}
            downloadLabel={translateUi('Tải tệp')}
            zoomInLabel={translateUi('Phóng to ảnh')}
            zoomOutLabel={translateUi('Thu nhỏ ảnh')}
            onClose={() => setExpanded(false)}
          />
        )}
      </YStack>
    );
  return (
    <YStack gap="$xs">
      {error != null && <ToastNotice tone="error">{translateUi('Không tải được tệp. Vui lòng thử lại.')}</ToastNotice>}
      <Button intent="outline" minWidth={0} height="auto" minHeight={44} disabled={pending} onPress={() => void open()}>
        <Text color="$actionTextThemed" minWidth={0} style={{ overflowWrap: 'anywhere' }}>
          {pending ? translateUi('Đang tải…') : (attachment.originalFilename ?? translateUi('Xem tệp đính kèm'))}
        </Text>
      </Button>
      {url && (
        <>
          <a href={url} download={attachment.originalFilename ?? 'attachment'}>
            {translateUi('Tải tệp')}
          </a>
          {attachment.mediaType.startsWith('image/') && (
            <img
              src={url}
              alt={attachment.originalFilename ?? translateUi('Ảnh đính kèm')}
              style={{ maxWidth: '100%', height: 'auto' }}
            />
          )}
          {attachment.mediaType.startsWith('video/') && <video src={url} controls style={{ maxWidth: '100%' }} />}
          <Button intent="ghost" onPress={() => setUrl(null)}>
            {translateUi('Đóng tệp')}
          </Button>
        </>
      )}
    </YStack>
  );
}
