import { useCallback, useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  OnboardingAnchor,
  Button,
  ChatMessageText,
  EmptyState,
  Input,
  LoadFailedState,
  MessageSquareText,
  Spinner,
  Text,
  ToastNotice,
  XStack,
  YStack,
} from '@di/ui';
import {
  CardActionsMenu,
  DesktopOverlay,
  DesktopOverlayClose,
  MessageBubble,
  useDraftChanges,
} from '@di/ui/desktop.web';
import { MessageComposer } from '@di/ui/message-composer.web';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import { agencyWorkspaceQueryOptions, agencyMemberRoleLabels, type AgencyMember } from '@repo/entities/agency';
import {
  agencyConversationMessages,
  createAgencyConversationSubscription,
  agencyConversationQueryOptions,
  downloadAgencyAttachment,
  type AgencyMessage,
} from '@repo/entities/conversation';
import {
  agencyConversationMutationOptions,
  type AgencyConversationDependencies,
} from '@repo/features/manage-agency-conversation';
import type { EventStreamClient, HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError, useConversationLayout } from '@/shared/lib';
import { consoleMultipart } from '@/shared/platform';
import { ConversationMedia } from '@/shared/ui';
import { useAgencyComposer } from '../model/use-agency-composer';
import styles from './agency-conversation.module.css';

type Props = {
  streamClient: EventStreamClient;
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  canSend: boolean;
  /** A tour can show the conversation without posting read receipts. */
  guideMode?: boolean;
};
export function AgencyConversationPage(props: Props) {
  const { t } = useConsoleText();
  const workspace = useQuery(agencyWorkspaceQueryOptions(props.client, props.sessionScope));
  const conversation = useInfiniteQuery(agencyConversationQueryOptions(props.client, props.sessionScope));
  if (workspace.isPending || conversation.isPending) return <Spinner size="small" />;
  if (
    workspace.isError ||
    conversation.isError ||
    workspace.data.organizationId !== conversation.data.pages[0]?.organizationId
  )
    return (
      <LoadFailedState
        message={t('Chưa tải được hội thoại Agency.')}
        onRetry={() => {
          void workspace.refetch();
          void conversation.refetch();
        }}
      />
    );
  return (
    <Conversation
      key={conversation.data.pages[0].currentMembershipId}
      {...props}
      name={workspace.data.name}
      members={workspace.data.members}
      history={conversation}
    />
  );
}

type History = ReturnType<typeof useInfiniteQuery<import('@repo/entities/conversation').AgencyConversation>>;
function Conversation({
  client,
  streamClient,
  sessionScope,
  getScope,
  canSend,
  guideMode,
  name,
  members,
  history,
}: Props & {
  name: string;
  members: AgencyMember[];
  history: History;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const d = { client, sessionScope, getScope, queryClient, multipart: consoleMultipart };
  const page = history.data!.pages[0]!;
  const entries = agencyConversationMessages(history.data!.pages);
  useEffect(() => {
    const subscription = createAgencyConversationSubscription({
      client: streamClient,
      queryClient,
      sessionScope,
      organizationId: page.organizationId,
    });
    const reconnect = () => {
      if (document.visibilityState === 'visible') void subscription.start();
      else subscription.stop();
    };
    reconnect();
    document.addEventListener('visibilitychange', reconnect);
    window.addEventListener('online', reconnect);
    return () => {
      subscription.stop();
      document.removeEventListener('visibilitychange', reconnect);
      window.removeEventListener('online', reconnect);
    };
  }, [streamClient, queryClient, sessionScope, page.organizationId]);
  const composer = useAgencyComposer(d, page.currentMembershipId);
  const read = useMutation(agencyConversationMutationOptions(d).read);
  const layout = useConversationLayout(page.organizationId, 'conversation');
  const readRef = useRef<string | undefined>(undefined);
  const reading = useRef(false);
  const [atBottom, setAtBottom] = useState(true);
  const [edited, setEdited] = useState<AgencyMessage | null>(null);
  const latestId = entries.at(-1)?.id;
  const acknowledge = useCallback(() => {
    if (
      guideMode ||
      !latestId ||
      !layout.pinned.current ||
      document.visibilityState !== 'visible' ||
      reading.current ||
      readRef.current === latestId
    )
      return;
    reading.current = true;
    read.mutate(latestId, {
      onSuccess: () => {
        readRef.current = latestId;
      },
      onSettled: () => {
        reading.current = false;
      },
    });
  }, [guideMode, latestId, layout.pinned, read.mutate]);
  useEffect(() => {
    acknowledge();
    document.addEventListener('visibilitychange', acknowledge);
    return () => document.removeEventListener('visibilitychange', acknowledge);
  }, [acknowledge, history.dataUpdatedAt]);
  const mentionOptions = members
    .filter((member) => member.active)
    .map((member) => ({
      id: member.id,
      label:
        members.filter((other) => other.active && other.name === member.name).length > 1
          ? `${member.name} (${member.email})`
          : member.name,
      description: t(agencyMemberRoleLabels[member.role]),
    }));
  const memberName = (id: string) => members.find((member) => member.id === id)?.name ?? t('Thành viên đã rời nhóm');
  const older = async () => {
    const node = layout.messages.current;
    const height = node?.scrollHeight ?? 0;
    const top = node?.scrollTop ?? 0;
    layout.pinned.current = false;
    setAtBottom(false);
    await history.fetchNextPage();
    requestAnimationFrame(() => {
      if (node?.isConnected) node.scrollTop = top + node.scrollHeight - height;
    });
  };
  return (
    <section ref={layout.columns} className={styles.frame} aria-label={t('Trao đổi Agency')}>
      <OnboardingAnchor id="console:agency-chat">
        <header className={styles.header}>
          <MessageSquareText size={24} color="$primary" />
          <YStack flex={1} minWidth={0} gap={4}>
            <Text fontSize={18} fontWeight="600" numberOfLines={2}>
              {name}
            </Text>
            <Text muted fontSize={12}>
              {t('{0} thành viên · Trao đổi nội bộ', members.filter((member) => member.active).length)}
            </Text>
          </YStack>
          <Button intent="link" disabled={history.isFetching} onPress={() => void history.refetch()}>
            {t('Làm mới')}
          </Button>
        </header>
      </OnboardingAnchor>
      <div
        ref={layout.messages}
        className={styles.messages}
        role="log"
        aria-label={t('Tin nhắn Agency')}
        onScroll={() => {
          layout.onScroll();
          setAtBottom(layout.pinned.current);
          acknowledge();
        }}
      >
        <div ref={layout.content} className={styles.content} style={{ flexGrow: entries.length ? undefined : 1 }}>
          {!entries.length && (
            <EmptyState
              title={t('Cùng trao đổi tại đây')}
              message={t('Chia sẻ thông tin và phối hợp với đội ngũ Agency.')}
              illustration={<OperationsEmptyIllustration kind="staff" />}
            />
          )}
          {history.hasNextPage && (
            <Button intent="link" disabled={history.isFetching} onPress={() => void older()}>
              {t(history.isFetchingNextPage ? 'Đang tải…' : 'Xem tin nhắn trước')}
            </Button>
          )}
          {entries.map((item) => {
            const legacyMentions = item.mentionedMembershipIds.filter(
              (id) => !item.body?.includes('@' + memberName(id)),
            );
            const mentionLabels = members
              .filter((member) => item.mentionedMembershipIds.includes(member.id))
              .flatMap((member) => [member.name, `${member.name} (${member.email})`]);
            return (
              <MessageBubble
                key={item.id}
                actions={
                  canSend && item.senderMembershipId === page.currentMembershipId ? (
                    <CardActionsMenu
                      label={t('Thao tác tin nhắn của bạn')}
                      options={[{ label: t('Sửa tin nhắn'), onSelect: () => setEdited(item) }]}
                    />
                  ) : undefined
                }
                own={item.senderMembershipId === page.currentMembershipId}
                author={item.senderName}
                timestamp={`${formatDateTime(item.createdAt, intl)}${item.updatedAt !== item.createdAt ? ' · ' + t('Đã chỉnh sửa') : ''}`}
                attachments={
                  item.attachments.length ? (
                    <XStack gap={8} flexWrap="wrap" minWidth={0}>
                      {item.attachments.map((file) => (
                        <ChatAttachment key={file.id} client={client} messageId={item.id} file={file} />
                      ))}
                    </XStack>
                  ) : undefined
                }
              >
                {item.body?.trim() || legacyMentions.length ? (
                  <YStack gap={6} minWidth={0}>
                    {item.body && (
                      <ChatMessageText selectable mentionLabels={mentionLabels}>
                        {item.body}
                      </ChatMessageText>
                    )}
                    {!!legacyMentions.length && (
                      <Text fontSize={12} color="$actionTextThemed" fontWeight="600">
                        {legacyMentions.map((id) => '@' + memberName(id)).join(', ')}
                      </Text>
                    )}
                  </YStack>
                ) : null}
              </MessageBubble>
            );
          })}
        </div>
      </div>
      {!atBottom && (
        <Button
          intent="link"
          onPress={() => {
            const node = layout.messages.current;
            if (node) node.scrollTop = node.scrollHeight;
            layout.pinned.current = true;
            setAtBottom(true);
            acknowledge();
          }}
        >
          {t('Về tin nhắn mới nhất')}
        </Button>
      )}
      <footer className={styles.footer}>
        {canSend ? (
          <>
            <OnboardingAnchor id="console:agency-composer">
              <MessageComposer
                presentation="desktop"
                value={composer.draft.body ?? ''}
                onChange={(body, mentionedMembershipIds) =>
                  composer.update({ body, mentionedMembershipIds: mentionedMembershipIds ?? [] })
                }
                mentionOptions={mentionOptions}
                mentionedIds={composer.draft.mentionedMembershipIds}
                mentionListLabel={t('Thành viên Agency')}
                disabled={composer.busy}
                loading={composer.busy}
                empty={!composer.draft.body?.trim() && !composer.draft.files.length}
                placeholder={t('Nhắn cho đội ngũ…')}
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                hint={t('Ảnh/video · Tối đa 10 tệp, 25 MB/tệp')}
                attachments={composer.draft.files}
                onFiles={composer.pick}
                onRemove={(index) => composer.update({ files: composer.draft.files.filter((_, i) => i !== index) })}
                onSend={() => void composer.send()}
              />
            </OnboardingAnchor>
            {composer.fileError && (
              <Text color="$danger" fontSize={12}>
                {t('Chọn tối đa 10 ảnh/video, mỗi tệp không quá 25 MB.')}
              </Text>
            )}
            {composer.error && (
              <ToastNotice eventKey={composer.error}>{message(requestError(composer.error))}</ToastNotice>
            )}
          </>
        ) : (
          <Text muted fontSize={13}>
            {t('Bạn có quyền xem hội thoại. Liên hệ quản trị Agency để được gửi tin.')}
          </Text>
        )}
      </footer>
      {edited && canSend && <EditMessage key={edited.id} d={d} item={edited} onClose={() => setEdited(null)} />}
    </section>
  );
}
function ChatAttachment({
  client,
  messageId,
  file,
}: {
  client: HttpClient;
  messageId: string;
  file: AgencyMessage['attachments'][number];
}) {
  const { t } = useConsoleText();
  const load = useCallback(
    (signal: AbortSignal) => downloadAgencyAttachment(client, messageId, file.id, signal),
    [client, messageId, file.id],
  );
  return (
    <ConversationMedia
      load={load}
      name={file.originalFilename ?? t('Tệp đính kèm')}
      mediaType={file.mediaType}
      sizeBytes={file.sizeBytes}
    />
  );
}
function EditMessage({
  d,
  item,
  onClose,
}: {
  d: AgencyConversationDependencies;
  item: AgencyMessage;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [body, setBody] = useState(item.body ?? '');
  const dirty = useDraftChanges(body);
  const action = useMutation(agencyConversationMutationOptions(d).edit);
  // Like the composer, Save stays disabled while the message would be left with nothing to send (owner Q2).
  const empty = !body.trim() && !item.attachments.length;
  return (
    <DesktopOverlay
      title={t('Sửa tin nhắn')}
      mode="dialog"
      onClose={onClose}
      closeDisabled={action.isPending}
      isDirty={dirty}
      footer={
        <>
          <DesktopOverlayClose intent="outline" disabled={action.isPending} onPress={onClose}>
            {t('Hủy')}
          </DesktopOverlayClose>
          <Button
            disabled={action.isPending || empty}
            onPress={() =>
              action.mutate(
                { id: item.id, body: body.trim() || null, expectedUpdatedAt: item.updatedAt },
                { onSuccess: onClose },
              )
            }
          >
            {t('Lưu thay đổi')}
          </Button>
        </>
      }
    >
      <Input
        render="textarea"
        aria-label={t('Nội dung tin nhắn')}
        value={body}
        onChangeText={setBody}
        maxLength={10000}
        minHeight={130}
        disabled={action.isPending}
      />
      {action.error && <ToastNotice eventKey={action.error}>{message(requestError(action.error))}</ToastNotice>}
    </DesktopOverlay>
  );
}
