import { assistantRecordPermissions, type AssistantProgress as ProgressStage } from '@repo/entities/assistant';
import { Fragment, useImperativeHandle, useMemo, useRef, useState, type ComponentProps, type Ref } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Input, LoadFailedState, Text, ToastNotice, XStack } from '@di/ui';
import {
  AssistantCitation,
  AssistantComposer,
  AssistantHeading,
  AssistantHistory,
  AssistantMarkdown,
  AssistantMessage,
  AssistantProgress,
  AssistantTranscript,
  AssistantUsage,
  AssistantWelcome,
  AssistantWorkspace,
  CardActionsMenu,
  DesktopOverlay,
} from '@di/ui/desktop.web';
import { ApiRequestError, type HttpClient, type EventStreamClient } from '@repo/shared/api';
import {
  assistantConversationsQuery,
  assistantHistoryQuery,
  assistantUsageQuery,
  assistantKeys,
  resolveAssistantCitation,
  type AssistantSource,
} from '@repo/entities/assistant';
import {
  askAssistantMutation,
  deleteAssistantConversation,
  retainAssistantRequest,
  cancelAssistantRequest,
  assistantRecoveryAction,
  updateAssistantConversation,
} from '@repo/features/ask-assistant';
import { daysBetween, zonedDate } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

/** A turn the backend did not keep: shown where it happened until the page is left. */
type FailedTurn = {
  id: string;
  conversationId: string | null;
  afterId: string | null;
  question: string;
  error: unknown;
};
// The question itself must change first, so it goes back to the composer instead of a retry.
const inputErrors = ['CHAT_INVALID_INPUT', 'CHAT_SENSITIVE_INPUT'];

type Draft = { read: () => string; write: (update: string | ((value: string) => string)) => void };

/** Typing re-renders only the composer, not the history and transcript around it. */
function DraftComposer({
  draft,
  ...props
}: Omit<ComponentProps<typeof AssistantComposer>, 'value' | 'onChange'> & { draft: Ref<Draft> }) {
  const [value, setValue] = useState('');
  useImperativeHandle(draft, () => ({ read: () => value, write: setValue }), [value]);
  return <AssistantComposer {...props} value={value} onChange={setValue} />;
}

/** Real API only. Scope-keyed remount in App prevents state from following a hotel/account switch. */
export function OwnerAssistantPage({
  client,
  accommodationId,
  hotelName,
  sessionScope,
  timeZone,
  streamClient,
  onOpenSource,
}: {
  client: HttpClient;
  streamClient: EventStreamClient;
  accommodationId: string;
  hotelName: string;
  sessionScope: string;
  timeZone: string;
  onOpenSource: (source: AssistantSource) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const deps = { client, accommodationId, sessionScope };
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(true);
  const draft = useRef<Draft>(null);
  const setDraft: Draft['write'] = (update) => draft.current?.write(update);
  const [query, setQuery] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [rename, setRename] = useState<{ id: string; title: string } | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [opening, setOpening] = useState(false);
  const [stage, setStage] = useState<ProgressStage>('CHECKING');
  const [streamText, setStreamText] = useState('');
  const [revealId, setRevealId] = useState<string | null>(null);
  const [failedTurns, setFailedTurns] = useState<FailedTurn[]>([]);
  const [focusKey, setFocusKey] = useState(0);
  const submitting = useRef(false);
  const stopping = useRef<AbortController | null>(null);
  const failedSeq = useRef(0);
  const pendingIntent = useRef<{ question: string; conversation_id: string | null; client_request_id: string } | null>(
    null,
  );
  const conversations = useQuery(assistantConversationsQuery(deps));
  const history = useQuery(assistantHistoryQuery(deps, selectedId));
  const usage = useQuery(assistantUsageQuery(deps));
  const send = useMutation(
    askAssistantMutation({ ...deps, queryClient, streamClient, onProgress: setStage, onText: setStreamText }),
  );
  const remove = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: (id: string) => deleteAssistantConversation(deps, id),
    onSuccess: async (_, id) => {
      if (id === selectedId) setSelectedId(null);
      setDeleteId(null);
      await queryClient.invalidateQueries({ queryKey: assistantKeys(deps) });
    },
  });
  const update = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: ({ id, ...change }: { id: string; title?: string; pinned?: boolean }) =>
      updateAssistantConversation(deps, id, change),
    onSuccess: async () => {
      setRename(null);
      await queryClient.invalidateQueries({ queryKey: [...assistantKeys(deps), 'conversations'] });
    },
  });
  const ask = async (retryQuestion?: string, retried?: string) => {
    const question = (retryQuestion ?? draft.current?.read() ?? '').trim();
    if (!question || submitting.current || send.isPending) return;
    submitting.current = true;
    if (retried) setFailedTurns((turns) => turns.filter((turn) => turn.id !== retried));
    const afterId = messages.at(-1)?.id ?? null;
    if (pendingIntent.current?.question !== question || pendingIntent.current.conversation_id !== selectedId) {
      pendingIntent.current = {
        question,
        conversation_id: selectedId,
        client_request_id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join(''),
      };
    }
    // A suggestion or retry is sent as is; a question being typed stays in the composer.
    if (retryQuestion === undefined) setDraft('');
    setStreamText('');
    setStage('CHECKING');
    const intent = pendingIntent.current;
    const controller = new AbortController();
    stopping.current = controller;
    try {
      const result = await send.mutateAsync({ ...intent, signal: controller.signal });
      const key = assistantHistoryQuery(deps, result.conversationId).queryKey;
      // Keep the delivered turn visible while history is revalidated, including a new conversation.
      queryClient.setQueryData(key, (previous: typeof history.data) => {
        if (previous?.some((item) => item.id === result.messageId)) return previous;
        return [
          ...(previous ?? history.data ?? []),
          {
            id: `${result.messageId}-user`,
            role: 'USER' as const,
            message: question,
            status: result.status,
            citations: [],
            createdAt: result.createdAt,
            accommodationId: result.accommodationId,
          },
          {
            id: result.messageId,
            role: 'ASSISTANT' as const,
            message: result.message,
            status: result.status,
            citations: result.citations,
            createdAt: result.createdAt,
            accommodationId: result.accommodationId,
          },
        ];
      });
      setRevealId(result.messageId);
      // Turns that failed before the first answer created the conversation now belong to it.
      if (!selectedId) {
        setFailedTurns((turns) =>
          turns.map((turn) => (turn.conversationId ? turn : { ...turn, conversationId: result.conversationId })),
        );
      }
      setSelectedId(result.conversationId);
      pendingIntent.current = null;
    } catch (error) {
      if (!retainAssistantRequest(error)) pendingIntent.current = null;
      setStreamText('');
      const code = error instanceof ApiRequestError && error.error.kind === 'http' ? error.error.code : undefined;
      if (inputErrors.includes(code ?? '')) setDraft((value) => value || question);
      // Only uncertain delivery keeps its key; a known failed turn can be explicitly retried.
      setFailedTurns((turns) => [
        ...turns,
        { id: String(++failedSeq.current), conversationId: selectedId, afterId, question, error },
      ]);
    } finally {
      submitting.current = false;
      stopping.current = null;
    }
  };
  const stop = () => {
    const controller = stopping.current;
    const intent = pendingIntent.current;
    if (!controller || !intent || controller.signal.aborted) return;
    controller.abort();
    // A stop right after sending can reach the server before the question does; ask again briefly.
    // An answer that finished first stays saved and appears when the history reloads.
    void (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (await cancelAssistantRequest(deps, intent.client_request_id).catch(() => false)) return;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      await queryClient.invalidateQueries({ queryKey: assistantKeys(deps) });
    })();
  };
  const select = (id: string | null) => {
    if (submitting.current || send.isPending) return;
    setSelectedId(id);
    setRevealId(null);
    setDraft('');
    send.reset();
    pendingIntent.current = null;
    // Failed turns of an unsaved conversation have nowhere to return to.
    setFailedTurns((turns) => turns.filter((turn) => turn.conversationId));
  };
  const openCitation = async (actionId: string) => {
    if (opening) return;
    setOpening(true);
    setActionError(null);
    try {
      const action = await resolveAssistantCitation(deps, actionId);
      if (action.accommodationId !== accommodationId) throw new Error('Invalid action scope');
      onOpenSource(action);
    } catch (error) {
      setActionError(error);
    } finally {
      setOpening(false);
    }
  };
  const progressLabel = {
    CHECKING: t('Đang đọc câu hỏi…'),
    LOOKING_UP: t('Đang tra cứu dữ liệu…'),
    WRITING: t('Đang soạn câu trả lời…'),
    VALIDATING: t('Đang hoàn tất câu trả lời…'),
  }[stage];
  const messageTime = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? ''
      : new Intl.DateTimeFormat(intl, {
          timeZone,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }).format(date);
  };
  const selected = conversations.data?.find((item) => item.id === selectedId);
  const matching = (conversations.data ?? []).filter((item) =>
    item.title.toLocaleLowerCase(intl).includes(query.toLocaleLowerCase(intl)),
  );
  // Days are counted in the hotel's calendar, like every other date on the Console.
  const today = zonedDate(Date.now(), timeZone);
  const recent = matching.filter((item) => !item.pinnedAt);
  const age = (item: (typeof matching)[number]) => daysBetween(zonedDate(item.updatedAt, timeZone), today);
  const historyGroups = [
    { label: t('Đã ghim'), items: matching.filter((item) => item.pinnedAt) },
    { label: t('Hôm nay'), items: recent.filter((item) => age(item) <= 0) },
    { label: t('Hôm qua'), items: recent.filter((item) => age(item) === 1) },
    { label: t('7 ngày qua'), items: recent.filter((item) => age(item) > 1 && age(item) <= 7) },
    { label: t('Cũ hơn'), items: recent.filter((item) => age(item) > 7) },
  ];
  const messages = selectedId ? (history.data ?? []).filter((item) => item.accommodationId === accommodationId) : [];
  const failed = failedTurns.filter((turn) => turn.conversationId === selectedId);
  const lastFailed = failed.at(-1);
  // Retry only the newest failure while nothing was answered after it.
  const retryable = lastFailed && lastFailed.afterId === (messages.at(-1)?.id ?? null) ? lastFailed.id : null;
  const failedAfter = (afterId: string | null) =>
    failed
      .filter((turn) => turn.afterId === afterId)
      .map((turn) => {
        const recovery = assistantRecoveryAction(turn.error);
        return (
          <Fragment key={turn.id}>
            <AssistantMessage role="user" label={t('Bạn')}>
              <Text style={{ whiteSpace: 'pre-wrap' }}>{turn.question}</Text>
            </AssistantMessage>
            <AssistantMessage role="assistant" label="StayFlow AI">
              <Text role="status">{message(requestError(turn.error))}</Text>
              {turn.id === retryable && (
                <XStack gap={16} flexWrap="wrap">
                  {turn.id === retryable && recovery === 'retry' && (
                    <Button intent="link" onPress={() => void ask(turn.question, turn.id)}>
                      {t('Thử lại')}
                    </Button>
                  )}
                  {turn.id === retryable && recovery !== 'new_conversation' && (
                    <Button
                      intent="link"
                      onPress={() => {
                        setFailedTurns((turns) => turns.filter((item) => item.id !== turn.id));
                        setDraft(turn.question);
                        setFocusKey((value) => value + 1);
                      }}
                    >
                      {t('Sửa câu hỏi')}
                    </Button>
                  )}
                  {turn.id === retryable && recovery === 'new_conversation' && (
                    <Button intent="link" onPress={() => select(null)}>
                      {t('Hội thoại mới')}
                    </Button>
                  )}
                </XStack>
              )}
            </AssistantMessage>
          </Fragment>
        );
      });
  // Each row carries its own menu; re-render the list only when what it shows changes, not on every
  // citation click or streamed fragment.
  const sidebar = useMemo(
    () => (
      <AssistantHistory
        title={t('Hội thoại')}
        newLabel={t('Hội thoại mới')}
        searchLabel={t('Tìm hội thoại…')}
        emptyLabel={t('Không có hội thoại phù hợp.')}
        closeLabel={t('Thu gọn lịch sử')}
        query={query}
        onQuery={setQuery}
        onNew={() => select(null)}
        onClose={() => setHistoryOpen(false)}
        selectedId={selectedId}
        groups={historyGroups}
        onSelect={select}
        actions={(id) => {
          const item = matching.find((conversation) => conversation.id === id)!;
          return (
            <CardActionsMenu
              label={t('Tùy chọn hội thoại')}
              options={[
                {
                  label: item.pinnedAt ? t('Bỏ ghim') : t('Ghim'),
                  onSelect: () => update.mutate({ id, pinned: !item.pinnedAt }),
                },
                { label: t('Đổi tên'), onSelect: () => setRename({ id, title: item.title }) },
                {
                  label: t('Xóa'),
                  destructive: true,
                  separatorBefore: true,
                  onSelect: () => {
                    if (!send.isPending) setDeleteId(id);
                  },
                },
              ]}
            />
          );
        }}
        footer={
          <AssistantUsage
            title={t('Sử dụng tháng này')}
            unavailableLabel={t('Chưa có dữ liệu')}
            percentage={usage.data?.percent}
            locale={intl}
            pendingLabel={usage.data?.pending ? t('Một số lượt đang chờ đối soát') : undefined}
          />
        }
      />
    ),
    [conversations.data, query, selectedId, send.isPending, usage.data, intl, timeZone],
  );
  return (
    <>
      <AssistantWorkspace
        historyOpen={historyOpen}
        sidebar={sidebar}
        header={
          <AssistantHeading
            title={selected?.title || t('Hội thoại mới')}
            historyLabel={historyOpen ? t('Thu gọn lịch sử') : t('Lịch sử hội thoại')}
            historyOpen={historyOpen}
            onToggleHistory={() => setHistoryOpen((value) => !value)}
          />
        }
        composer={
          <DraftComposer
            draft={draft}
            onSend={() => void ask()}
            placeholder={t('Hỏi về khách sạn của bạn…')}
            label={t('Câu hỏi cho trợ lý')}
            sendLabel={t('Gửi câu hỏi')}
            hotelName={hotelName}
            note={t('Enter để gửi · Shift + Enter để xuống dòng')}
            onCancelEdit={() => {}}
            cancelLabel={t('Hủy')}
            focusKey={focusKey}
            busy={send.isPending}
            // Once the answer streams it is already saved; there is nothing left to stop.
            onStop={streamText ? undefined : stop}
            stopLabel={t('Dừng trả lời')}
          />
        }
      >
        <AssistantTranscript
          label={t('Nội dung hội thoại')}
          revision={`${selectedId}:${messages.length}:${failed.length}:${send.isPending}:${stage}:${streamText.length}`}
        >
          {conversations.isError && (
            <LoadFailedState message={t('Chưa tải được hội thoại.')} onRetry={() => void conversations.refetch()} />
          )}
          {selectedId && history.isPending && <Text muted>{t('Đang tải…')}</Text>}
          {selectedId && history.isError && (
            <LoadFailedState message={t('Chưa tải được hội thoại.')} onRetry={() => void history.refetch()} />
          )}
          {!selectedId && !send.isPending && failed.length === 0 && (
            <AssistantWelcome
              title={t('Hôm nay tôi có thể giúp gì cho bạn?')}
              description={t('Hỏi về đặt phòng, vận hành và tình hình khách sạn.')}
              suggestions={[
                'Tình trạng phòng hiện tại?',
                'Nhân viên nào đang trong ca?',
                'Hàng nào sắp hết?',
                'Doanh thu hôm nay?',
              ]}
              onSelect={(suggestion) => void ask(suggestion)}
            />
          )}
          {failedAfter(null)}
          {messages.map((item) => (
            <Fragment key={item.id}>
              <AssistantMessage
                role={item.role === 'USER' ? 'user' : 'assistant'}
                label={item.role === 'USER' ? t('Bạn') : 'StayFlow AI'}
              >
                {item.role === 'USER' ? (
                  <Text style={{ whiteSpace: 'pre-wrap' }}>{item.message}</Text>
                ) : (
                  <AssistantMarkdown
                    reveal={item.id === revealId}
                    locale={intl}
                    timeZone={timeZone}
                    text={item.message}
                    moreLabel={t('Xem thêm')}
                    lessLabel={t('Thu gọn')}
                    citations={item.citations.filter((citation) => assistantRecordPermissions[citation.type])}
                    onOpenCitation={(id) => void openCitation(id)}
                  />
                )}
                {item.citations.some(
                  (citation) =>
                    assistantRecordPermissions[citation.type] && !item.message.includes(`](cite:${citation.actionId})`),
                ) && (
                  <>
                    <XStack gap={8} flexWrap="wrap">
                      {item.citations
                        .filter(
                          (citation) =>
                            assistantRecordPermissions[citation.type] &&
                            !item.message.includes(`](cite:${citation.actionId})`),
                        )
                        .map((citation) => (
                          <AssistantCitation
                            key={citation.actionId}
                            label={citation.label}
                            onOpen={() => void openCitation(citation.actionId)}
                          />
                        ))}
                    </XStack>
                  </>
                )}
                {item.role === 'ASSISTANT' && (
                  <Text muted fontSize={12}>
                    <time
                      dateTime={item.createdAt}
                      title={`${hotelName} · ${timeZone}`}
                      aria-label={`${messageTime(item.createdAt)} · ${hotelName} · ${timeZone}`}
                    >
                      {messageTime(item.createdAt)}
                    </time>
                  </Text>
                )}
              </AssistantMessage>
              {failedAfter(item.id)}
            </Fragment>
          ))}
          {send.isPending && (
            <>
              <AssistantMessage role="user" label={t('Bạn')}>
                <Text>{send.variables?.question}</Text>
              </AssistantMessage>
              <AssistantMessage role="assistant" label="StayFlow AI">
                {streamText ? (
                  <AssistantMarkdown
                    locale={intl}
                    timeZone={timeZone}
                    text={streamText.replace(/\[[^\]]*\]?\(cite:[^)]*$/, '')}
                    citations={[]}
                  />
                ) : (
                  <AssistantProgress label={progressLabel} />
                )}
              </AssistantMessage>
            </>
          )}
        </AssistantTranscript>
      </AssistantWorkspace>
      {update.isError && <ToastNotice eventKey={update.error}>{message(requestError(update.error))}</ToastNotice>}
      {remove.isError && <ToastNotice eventKey={remove.error}>{message(requestError(remove.error))}</ToastNotice>}
      {!!actionError && (
        <ToastNotice eventKey={actionError}>
          {t('Không thể mở nguồn. Vui lòng kiểm tra quyền hoặc thử lại.')}
        </ToastNotice>
      )}
      {rename && (
        <DesktopOverlay
          mode="dialog"
          showClose
          title={t('Đổi tên hội thoại')}
          label={t('Đổi tên hội thoại')}
          onClose={() => setRename(null)}
        >
          <Input
            aria-label={t('Tên hội thoại')}
            value={rename.title}
            maxLength={80}
            autoFocus
            onChangeText={(title) => setRename({ ...rename, title })}
            onSubmitEditing={() => update.mutate({ id: rename.id, title: rename.title.trim() })}
          />
          <Button
            disabled={update.isPending}
            onPress={() => update.mutate({ id: rename.id, title: rename.title.trim() })}
          >
            {t('Lưu')}
          </Button>
        </DesktopOverlay>
      )}
      {deleteId && (
        <DesktopOverlay
          mode="dialog"
          showClose
          title={t('Xóa hội thoại')}
          label={t('Xóa hội thoại')}
          onClose={() => setDeleteId(null)}
        >
          <Text>{t('Xóa hội thoại này?')}</Text>
          <Button disabled={remove.isPending} onPress={() => remove.mutate(deleteId)}>
            {t('Xóa')}
          </Button>
        </DesktopOverlay>
      )}
    </>
  );
}
