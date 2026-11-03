import { ResizablePanels, usePanelOpen } from '@/shared/ui';
import { formatPhone } from '@repo/shared/lib';
import { accountTypeLabel } from '@/shared/lib';
import { useCallback, useEffect, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  canHandleTicket,
  canReplyToTicket,
  ticketQueryOptions,
  ticketMessagesQueryOptions,
  supportAttachmentsQueryOptions,
  downloadSupportAttachment,
  supportCategoryLabels,
  supportStatusLabels,
  type SupportParty,
} from '@repo/entities/support';
import { accommodationCollectionQueryOptions } from '@repo/entities/property';
import { agencyCollectionQueryOptions } from '@repo/entities/agency';
import { manageSupportMutationOptions, supportFileAccept } from '@repo/features/manage-support-ticket';
import {
  LoadFailedState,
  EmptyState,
  ToastNotice,
  Button,
  Tabs,
  Text,
  XStack,
  YStack,
  StatusPill,
  Paperclip,
  ChatMessageText,
  Info,
  ArrowLeft,
} from '@di/ui';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import { MessageBubble } from '@di/ui/desktop.web';
import { MessageComposer } from '@di/ui/message-composer.web';
import { RecordFields, RecordSection } from '@di/ui/record-detail.web';
import { saveConsoleFile } from '@/shared/platform';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError } from '@/shared/lib';
import { useSupportComposer } from '../model/use-support-composer';
import { TicketImage } from './ticket-image';
import { useConversationLayout } from '@/shared/lib';
import styles from './support-thread.module.css';
const date = (value: string, locale: string) => formatDateTime(value, locale);
export function SupportThread({
  client,
  sessionScope,
  getScope,
  actorType,
  actorId,
  permissionCodes,
  accommodationId,
  id,
  onBack,
  onHotelOpen,
  embedded = false,
  focused = false,
  onFocusExit,
  onDraftChange,
}: {
  embedded?: boolean;
  focused?: boolean;
  onFocusExit?: () => void;
  onDraftChange?: (dirty: boolean, busy: boolean, discard: () => void) => void;
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  actorType: string;
  actorId: string;
  permissionCodes?: readonly string[];
  /** Null opens an Agency's own ticket to Admin, which has no hotel and is never transferred. */
  accommodationId: string | null;
  id: string;
  onBack?: () => void;
  onHotelOpen?: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const ticket = useQuery(ticketQueryOptions(client, sessionScope, accommodationId, id));
  const [tab, setTab] = useState('conversation');
  const canReadNotes =
    (actorType === 'ADMIN' || actorType === 'AGENCY') &&
    (!permissionCodes || permissionCodes.includes('admin.ticket.read'));
  const notesActive = tab === 'notes' && canReadNotes;
  const activeTab = tab === 'notes' && !canReadNotes ? 'conversation' : tab;
  const publicMessages = useInfiniteQuery(ticketMessagesQueryOptions(client, sessionScope, accommodationId, id));
  const notes = useInfiniteQuery({
    ...ticketMessagesQueryOptions(client, sessionScope, accommodationId, id, true),
    enabled: notesActive,
  });
  const messages = notesActive ? notes : publicMessages;
  const hotels = useQuery({
    ...accommodationCollectionQueryOptions(client, sessionScope),
    enabled: accommodationId !== null && (!permissionCodes || permissionCodes.includes('admin.client.read')),
  });
  const agencies = useQuery({
    ...agencyCollectionQueryOptions(client, sessionScope),
    enabled: accommodationId === null && actorType === 'ADMIN',
  });
  const action = useMutation(
    manageSupportMutationOptions({
      client,
      queryClient,
      sessionScope,
      getScope,
    }),
  );
  const publicComposer = useSupportComposer(client, sessionScope, getScope, accommodationId, id);
  const noteComposer = useSupportComposer(client, sessionScope, getScope, accommodationId, id, true);
  const composer = notesActive ? noteComposer : publicComposer;
  // Send stays disabled while there is nothing to send (owner Q2); `sendDisabled` overrides the composer's own lock.
  const draftEmpty = !composer.draft.trim();
  const busy = publicComposer.busy || noteComposer.busy;
  const discard = useCallback(() => {
    publicComposer.discard();
    noteComposer.discard();
  }, [publicComposer.discard, noteComposer.discard]);
  const [savedDetailsOpen, setSavedDetailsOpen] = usePanelOpen('stayflow.ticket.details.open', false);
  const detailsOpen = savedDetailsOpen && !focused;
  const setDetailsOpen = (open: boolean) => {
    onFocusExit?.();
    setSavedDetailsOpen(open);
  };
  const dirty =
    !!publicComposer.draft.trim() ||
    publicComposer.files.length > 0 ||
    !!noteComposer.draft.trim() ||
    noteComposer.files.length > 0;
  useEffect(() => {
    onDraftChange?.(dirty, busy, discard);
  }, [dirty, busy, discard, onDraftChange]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, busy]);
  const layout = useConversationLayout(ticket.data?.id, activeTab);
  // The API returns oldest-first pages; finish the initial load to open at the latest reply.
  useEffect(() => {
    if (messages.hasNextPage && !messages.isFetching && !messages.isError) void messages.fetchNextPage();
  }, [messages.hasNextPage, messages.isFetching, messages.isError, messages.fetchNextPage]);

  if (ticket.isPending) return <Text>{t('Đang tải ticket…')}</Text>;
  if (!ticket.data || ticket.isError)
    return (
      <>
        <ToastNotice
          tone="error"
          action={{ label: t('Thử lại'), onPress: () => void ticket.refetch() }}
          eventKey={ticket.error}
        >
          {t('Không tải được ticket hoặc bạn không có quyền truy cập.')}
        </ToastNotice>
        <LoadFailedState message={t('Chưa tải được ticket.')} onRetry={() => void ticket.refetch()} />
      </>
    );
  const item = ticket.data;
  const handling = canHandleTicket(item, actorType);
  const canReply = canReplyToTicket(item, actorType, permissionCodes);
  const publicEntries = [
    {
      id: item.id,
      senderType: item.senderType,
      senderId: item.senderId,
      senderName: item.senderName,
      content: item.content,
      createdAt: item.createdAt,
    },
    ...(publicMessages.data?.pages.flatMap((p) => p.items) ?? []),
  ];
  const entries = notesActive ? (notes.data?.pages.flatMap((p) => p.items) ?? []) : publicEntries;
  // R6-web-07: names come from the directories the caller can read; an unknown one never falls back to the raw id.
  const agencyName = agencies.data?.find((a) => a.id === item.agencyId)?.name;
  const name =
    accommodationId === null
      ? agencyName
        ? t('Đối tác {0}', agencyName)
        : t('Đối tác')
      : (hotels.data?.find((h) => h.id === accommodationId)?.name ?? '—');
  const tone = item.status === 'COMPLETED' ? 'success' : item.status === 'ACCEPTED' ? 'warning' : 'info';
  const role = (party: SupportParty) => accountTypeLabel(party, t);
  // R7-20: an author reads by name and role ("Phạm Thu Hương · Nhân viên"); the role alone when no name is known.
  const author = (entry: { senderType: SupportParty; senderName?: string | null }) =>
    entry.senderName ? `${entry.senderName} · ${role(entry.senderType)}` : role(entry.senderType);
  const details = [
    [t('Danh mục'), message(supportCategoryLabels[item.category])],
    [t('Bên xử lý'), role(item.handlingParty)],
    [t('Ngày tạo'), date(item.createdAt, intl)],
    [t('Cập nhật gần nhất'), date(item.updatedAt, intl)],
  ];
  const timelineItems = [
    { title: t('Đã mở ticket'), detail: `${author(item)} · ${date(item.createdAt, intl)}` },
    ...(publicEntries.length > 1
      ? [
          {
            title: t('Phản hồi gần nhất'),
            detail: `${author(publicEntries[publicEntries.length - 1]!)} · ${date(publicEntries[publicEntries.length - 1]!.createdAt, intl)}`,
          },
        ]
      : []),
    {
      title: t('Hiện tại: {0}', message(supportStatusLabels[item.status])),
      detail: t('{0} phụ trách', role(item.handlingParty)),
    },
  ];
  const timeline = (
    <ol className={styles.timeline} aria-label={t('Tiến trình ticket')}>
      {timelineItems.map((item, index) => (
        <li key={item.title} className={styles.timelineItem}>
          <div className={styles.timelineRail} aria-hidden="true">
            <span className={styles.timelineDot} />
            {index < timelineItems.length - 1 && <span className={styles.timelineLine} />}
          </div>
          <div className={styles.timelineContent}>
            <Text fontSize={14} fontWeight="600">
              {item.title}
            </Text>
            <Text muted fontSize={12}>
              {item.detail}
            </Text>
          </div>
        </li>
      ))}
    </ol>
  );
  return (
    <YStack className={embedded ? styles.embedded : undefined} gap={12} width="100%" minWidth={0}>
      {embedded && onBack && (
        <div className={styles.mobileNavigation}>
          <Button intent="ghost" onPress={onBack} aria-label={t('Quay lại ticket')}>
            {t('Danh sách ticket')}
          </Button>
        </div>
      )}
      <ResizablePanels
        containerRef={layout.columns}
        enabled
        minSide={280}
        minMain={420}
        side="end"
        showToggle={false}
        storageKey="stayflow.ticket.details.width"
        label={t('Thông tin ticket')}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        className={`${styles.columns} ${detailsOpen ? '' : styles.expanded}`}
      >
        <section className={styles.conversation} aria-label={t('Hội thoại ticket')}>
          <XStack className={styles.chatHeader} data-console-toolbar="true" gap={8} alignItems="center" flexWrap="wrap">
            {onBack && !embedded && (
              <Button intent="ghost" onPress={onBack} aria-label={t('Quay lại ticket')}>
                <ArrowLeft size={18} color="$actionTextThemed" />
              </Button>
            )}
            <YStack flex={1} minWidth={160} gap={4}>
              <Text
                role="heading"
                aria-level={embedded ? 2 : 1}
                fontSize={embedded ? 18 : 20}
                fontWeight="600"
                numberOfLines={2}
              >
                {item.content.split('\n')[0]}
              </Text>
              <Text muted fontSize={12} numberOfLines={1}>
                {item.code} · {name}
              </Text>
            </YStack>
            <YStack alignSelf="center">
              <StatusPill tone={tone}>{message(supportStatusLabels[item.status])}</StatusPill>
            </YStack>
            <Button
              intent="ghost"
              compactAction
              aria-label={detailsOpen ? t('Thu gọn thông tin') : t('Hiện thông tin')}
              aria-expanded={detailsOpen}
              aria-controls="ticket-information"
              onPress={() => setDetailsOpen(!detailsOpen)}
            >
              <Info size={18} color="$actionTextThemed" />
            </Button>
          </XStack>
          <XStack
            paddingHorizontal={16}
            justifyContent="space-between"
            alignItems="center"
            borderBottomWidth={1}
            borderColor="$borderColor"
            flexShrink={0}
            gap={12}
            flexWrap="wrap"
          >
            <Tabs
              compact
              value={activeTab}
              onChange={(value) => {
                if (!busy) setTab(value);
              }}
              items={[
                { value: 'conversation', label: t('Trao đổi') },
                ...(canReadNotes ? [{ value: 'notes', label: t('Ghi chú nội bộ') }] : []),
                { value: 'activity', label: t('Tiến trình') },
              ]}
            />
            <Text muted fontSize={12}>
              {t('Cập nhật lúc {0}', formatDateTime(item.updatedAt, intl))}
            </Text>
          </XStack>
          <div
            ref={layout.messages}
            onScroll={layout.onScroll}
            className={styles.messages}
            role="region"
            aria-label={
              notesActive
                ? t('Ghi chú nội bộ')
                : activeTab === 'conversation'
                  ? t('Nội dung trao đổi')
                  : t('Tiến trình ticket')
            }
          >
            <div ref={layout.content} className={styles.messageContent}>
              {activeTab === 'activity' ? (
                timeline
              ) : (
                <>
                  {notesActive && (
                    <Text muted fontSize={12}>
                      {actorType === 'AGENCY'
                        ? t('Chỉ thành viên Agency có quyền xem ticket này. Khách hàng không thấy ghi chú.')
                        : t('Chỉ quản trị StayFlow có quyền xem ticket này. Agency và khách hàng không thấy ghi chú.')}
                    </Text>
                  )}
                  {notesActive && !notes.isPending && !notes.isError && entries.length === 0 && (
                    <EmptyState
                      illustration={<OperationsEmptyIllustration kind="tasks" compact />}
                      title={t('Chưa có ghi chú nội bộ')}
                      message={t('Ghi lại thông tin cần bàn giao hoặc trao đổi với đồng nghiệp.')}
                    />
                  )}
                  {notesActive && notes.isPending && <Text muted>{t('Đang tải ghi chú…')}</Text>}
                  {entries.map((e, index) => (
                    <MessageBubble
                      presentation="compact"
                      key={e.id}
                      own={e.senderType === actorType && e.senderId === actorId}
                      author={author(e)}
                      timestamp={date(e.createdAt, intl)}
                      avatar={
                        <YStack
                          width={32}
                          height={32}
                          borderRadius={16}
                          backgroundColor="$subtle"
                          alignItems="center"
                          justifyContent="center"
                        >
                          <Text color="$primary" fontSize={11} fontWeight="600">
                            {e.senderType === 'ADMIN'
                              ? 'DI'
                              : e.senderType === 'AGENCY'
                                ? 'AG'
                                : e.senderType === 'STAFF'
                                  ? t('NV')
                                  : t('CH')}
                          </Text>
                        </YStack>
                      }
                      attachments={
                        <TicketFiles
                          client={client}
                          scope={sessionScope}
                          hotel={accommodationId}
                          ticket={id}
                          message={!notesActive && index === 0 ? undefined : e.id}
                        />
                      }
                    >
                      <ChatMessageText>{e.content}</ChatMessageText>
                    </MessageBubble>
                  ))}
                  {messages.isError && (
                    <>
                      <ToastNotice
                        tone="error"
                        action={{ label: t('Tải lại hội thoại'), onPress: () => void messages.refetch() }}
                        eventKey={messages.error}
                      >
                        {t('Không tải được hội thoại.')}
                      </ToastNotice>
                      {!messages.data && (
                        <LoadFailedState
                          message={t('Chưa tải được hội thoại.')}
                          onRetry={() => void messages.refetch()}
                        />
                      )}
                    </>
                  )}
                  {messages.hasNextPage && (
                    <Button
                      intent="outline"
                      disabled={messages.isFetchingNextPage}
                      onPress={() => void messages.fetchNextPage()}
                    >
                      {t('Tải thêm phản hồi')}
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
          {((canReply && activeTab === 'conversation') ||
            (notesActive && (!permissionCodes || permissionCodes.includes('admin.ticket.reply')))) && (
            <div className={styles.composer}>
              {!!composer.error && (
                <ToastNotice tone="error" eventKey={composer.error}>
                  {message(composer.error)}
                </ToastNotice>
              )}
              <MessageComposer
                presentation="desktop"
                value={composer.draft}
                disabled={composer.busy || composer.saved}
                loading={composer.busy}
                sendDisabled={composer.busy || draftEmpty}
                empty={draftEmpty}
                accept={supportFileAccept}
                placeholder={notesActive ? t('Viết ghi chú cho đồng nghiệp…') : t('Nhập nội dung phản hồi…')}
                hint={t('Tối đa 5 tệp · 10 MB/tệp · PNG, JPEG, WebP, PDF')}
                labels={{
                  input: notesActive ? t('Ghi chú nội bộ') : t('Phản hồi'),
                  attach: t('Đính kèm ảnh / PDF'),
                  send: composer.busy
                    ? t('Đang gửi…')
                    : composer.saved
                      ? t('Thử lại đính kèm')
                      : notesActive
                        ? t('Gửi ghi chú')
                        : t('Gửi phản hồi'),
                  sending: t('Đang gửi…'),
                  remove: (name) => t('Bỏ tệp {0}', name),
                }}
                attachments={composer.files.map((file) => ({ name: file.name, mediaType: file.mediaType }))}
                onChange={composer.setDraft}
                onFiles={composer.pick}
                onRemove={composer.remove}
                onSend={() => void composer.send()}
              />
            </div>
          )}
        </section>
        <aside id="ticket-information" className={styles.sidebar}>
          <div className={styles.narrowInfoActions}>
            <Button intent="outline" onPress={() => setDetailsOpen(false)}>
              {t('Thu gọn thông tin')}
            </Button>
          </div>
          <div className={styles.detailsBody}>
            <Text role="heading" aria-level={2} fontSize={16} fontWeight="600">
              {t('Thông tin ticket')}
            </Text>
            <RecordSection title={t('Trạng thái')} divider={false}>
              <div className={styles.status}>
                <StatusPill tone={tone}>{message(supportStatusLabels[item.status])}</StatusPill>
              </div>
              <Text muted fontSize={12}>
                {t('Yêu cầu do {0} xử lý.', role(item.handlingParty))}
              </Text>
            </RecordSection>
            <RecordSection title={t('Liên hệ')}>
              <RecordFields
                items={[
                  {
                    label: accommodationId === null ? t('Đối tác') : t('Khách sạn'),
                    wide: true,
                    value: onHotelOpen ? (
                      <Button intent="link" justifyContent="flex-start" onPress={onHotelOpen}>
                        {name}
                      </Button>
                    ) : (
                      name
                    ),
                  },
                  { label: t('Người gửi'), value: author(item), wide: true },
                  {
                    label: t('Email'),
                    wide: true,
                    value: item.senderEmail ? (
                      <a href={`mailto:${encodeURIComponent(item.senderEmail)}`}>{item.senderEmail}</a>
                    ) : (
                      t('Chưa cung cấp')
                    ),
                  },
                  {
                    label: t('Số điện thoại'),
                    wide: true,
                    value: item.senderPhone ? (
                      <a href={`tel:${encodeURIComponent(item.senderPhone)}`}>{formatPhone(item.senderPhone)}</a>
                    ) : (
                      t('Chưa cung cấp')
                    ),
                  },
                ]}
              />
            </RecordSection>
            <RecordSection title={t('Tiến trình ticket')}>
              <RecordFields items={details.map(([label, value]) => ({ label: label!, value, wide: true }))} />
            </RecordSection>
          </div>
          {handling && (
            <YStack className={styles.detailsActions} gap={8}>
              {item.status === 'OPEN' && (!permissionCodes || permissionCodes.includes('admin.ticket.status')) && (
                <Button
                  disabled={action.isPending}
                  onPress={() =>
                    action.mutate({
                      kind: 'status',
                      accommodationId,
                      id,
                      status: 'ACCEPTED',
                    })
                  }
                >
                  {t('Tiếp nhận')}
                </Button>
              )}
              {item.status === 'ACCEPTED' && (!permissionCodes || permissionCodes.includes('admin.ticket.status')) && (
                <Button
                  disabled={action.isPending}
                  onPress={() =>
                    action.mutate({
                      kind: 'status',
                      accommodationId,
                      id,
                      status: 'COMPLETED',
                    })
                  }
                >
                  {t('Hoàn thành')}
                </Button>
              )}
              {accommodationId !== null && (!permissionCodes || permissionCodes.includes('admin.ticket.transfer')) && (
                <Button
                  intent="outline"
                  disabled={action.isPending}
                  onPress={() =>
                    action.mutate({
                      kind: 'transfer',
                      accommodationId,
                      id,
                      handlingParty: item.handlingParty === 'AGENCY' ? 'ADMIN' : 'AGENCY',
                    })
                  }
                >
                  {t('Chuyển sang {0}', role(item.handlingParty === 'AGENCY' ? 'ADMIN' : 'AGENCY'))}
                </Button>
              )}
            </YStack>
          )}
          {action.isError && (
            <ToastNotice tone="error" eventKey={action.error}>
              {t('Thao tác thất bại: {0}', message(requestError(action.error)))}
            </ToastNotice>
          )}
        </aside>
      </ResizablePanels>
    </YStack>
  );
}
function TicketFiles({
  client,
  scope,
  hotel,
  ticket,
  message,
}: {
  client: HttpClient;
  scope: string;
  hotel: string | null;
  ticket: string;
  message?: string;
}) {
  const { t } = useConsoleText();
  const query = useQuery(supportAttachmentsQueryOptions(client, scope, hotel, ticket, message));
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState('');
  async function open(id: string, name: string) {
    setBusy(id);
    setError(false);
    try {
      const blob = unwrapApiResult(await downloadSupportAttachment(client, hotel, ticket, id));
      saveConsoleFile(blob, name);
    } catch {
      setError(true);
    } finally {
      setBusy('');
    }
  }
  return (
    <>
      {query.data?.map((file) =>
        file.contentType.startsWith('image/') ? (
          <TicketImage key={file.id} client={client} hotel={hotel} ticket={ticket} file={file} />
        ) : (
          <Button
            key={file.id}
            intent="outline"
            alignSelf="flex-start"
            disabled={!!busy}
            onPress={() => void open(file.id, file.originalFilename)}
          >
            <Paperclip size={16} color="$actionTextThemed" />
            <Text color="$actionTextThemed" numberOfLines={1} maxWidth={240}>
              {file.originalFilename}
            </Text>
          </Button>
        ),
      )}
      {(query.isError || error) && (
        <ToastNotice tone="error" eventKey={error ? undefined : query.error}>
          {error ? t('Không tải được tệp đính kèm.') : t('Không tải được danh sách đính kèm.')}
        </ToastNotice>
      )}
    </>
  );
}
