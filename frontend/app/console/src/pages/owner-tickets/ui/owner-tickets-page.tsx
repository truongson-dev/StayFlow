import type { HttpClient } from '@repo/shared/api';
import { YStack, XStack, Text, Button, ListChecks, Mail } from '@di/ui';
import { useCallback, useRef, useState } from 'react';
import { ViewSwitcher } from '@di/ui/data-workspace.web';
import { ConfirmationDialog } from '@/shared/ui';
import { SupportThread } from '@/widgets/support-thread';
import { SupportInbox } from '@/widgets/support-inbox';
import { useConsoleText } from '@/shared/i18n';
export function OwnerTicketsPage({
  client,
  sessionScope,
  getScope,
  actorType,
  actorId,
  accommodationId,
  view = '',
  onNavigate,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  actorType: string;
  actorId: string;
  accommodationId?: string;
  view?: string;
  onNavigate: (path: string) => void;
}) {
  const { t } = useConsoleText();
  const inbox = view === 'inbox' || view.startsWith('inbox/');
  const [hotel, id] = (inbox ? view.slice(6) : view).split('/').map(decodeURIComponent);
  const [draft, setDraft] = useState({ dirty: false, busy: false });
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const discardDraft = useRef<() => void>(() => {});
  const reportDraft = useCallback((dirty: boolean, busy: boolean, discard: () => void) => {
    discardDraft.current = discard;
    setDraft({ dirty, busy });
  }, []);
  const navigate = (path: string) => {
    if (draft.busy || path === '/owner/tickets' + (view ? '/' + view : '')) return;
    if (draft.dirty) {
      setPendingPath(path);
      return;
    }
    onNavigate(path);
  };
  const listPath = '/owner/tickets' + (inbox ? '/inbox' : '');
  if (!accommodationId) return <Text>{t('Chọn khách sạn để xem ticket.')}</Text>;
  if (actorType === 'STAFF' && hotel && hotel !== accommodationId)
    return (
      <YStack gap={12}>
        <Text>{t('Không tải được ticket hoặc bạn không có quyền truy cập.')}</Text>
        <Button intent="outline" onPress={() => onNavigate('/owner/tickets')}>
          {t('Quay lại')}
        </Button>
      </YStack>
    );
  const thread =
    hotel && id ? (
      <SupportThread
        onBack={() => navigate(listPath)}
        key={`${hotel}/${id}`}
        client={client}
        sessionScope={sessionScope}
        getScope={getScope}
        actorType={actorType}
        actorId={actorId}
        accommodationId={hotel}
        id={id}
        embedded={inbox}
        onDraftChange={reportDraft}
      />
    ) : (
      <Text muted>{t('Chọn ticket để xem hội thoại.')}</Text>
    );
  const modes = (
    <XStack marginLeft="auto">
      <ViewSwitcher
        label={t('Kiểu hiển thị ticket')}
        value={inbox ? 'inbox' : 'list'}
        disabled={draft.busy}
        options={[
          { value: 'list', label: t('Danh sách'), icon: ListChecks },
          { value: 'inbox', label: t('Hộp thư'), icon: Mail },
        ]}
        onValueChange={(value) => navigate('/owner/tickets' + (value === 'inbox' ? '/inbox' : ''))}
      />
    </XStack>
  );
  return (
    <YStack gap={12} minWidth={0}>
      {pendingPath && (
        <ConfirmationDialog
          title={t('Bỏ phản hồi chưa gửi?')}
          description={t('Nội dung và tệp đính kèm chưa gửi sẽ bị bỏ khi chuyển ticket.')}
          busy={draft.busy}
          confirmLabel={t('Bỏ bản nháp')}
          onClose={() => setPendingPath(null)}
          onConfirm={() => {
            discardDraft.current();
            setDraft({ dirty: false, busy: false });
            setPendingPath(null);
            onNavigate(pendingPath);
          }}
        />
      )}
      {!inbox && hotel && id ? (
        <>
          {modes}
          {thread}
        </>
      ) : (
        <SupportInbox
          compact={inbox}
          selectedId={id}
          thread={thread}
          toolbarEnd={modes}
          actorType={actorType}
          client={client}
          sessionScope={sessionScope}
          getScope={getScope}
          accommodationId={accommodationId}
          onOpen={(h, ticket) =>
            h && navigate(listPath + '/' + encodeURIComponent(h) + '/' + encodeURIComponent(ticket))
          }
        />
      )}
    </YStack>
  );
}
