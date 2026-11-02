import { ListChecks, Mail } from '@di/ui';
import { SelectPopover } from '@di/ui/select-popover.web';
import { useCallback, useRef, useState } from 'react';
import { ViewSwitcher } from '@di/ui/data-workspace.web';
import { ConfirmationDialog } from '@/shared/ui';
import type { HttpClient } from '@repo/shared/api';
import { XStack, Text, YStack } from '@di/ui';
import { SupportThread } from '@/widgets/support-thread';
import { SupportInbox } from '@/widgets/support-inbox';
import { useConsoleText } from '@/shared/i18n';
import { ticketWorkspace } from '../lib/ticket-route';
export function ProviderTicketsPage({
  client,
  sessionScope,
  getScope,
  actorType,
  actorId,
  permissionCodes,
  view = '',
  onNavigate,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  actorType: string;
  actorId: string;
  permissionCodes?: readonly string[];
  accommodationId?: string;
  view?: string;
  onNavigate: (path: string) => void;
}) {
  const { t } = useConsoleText();
  const basePath = actorType === 'ADMIN' ? '/admin' : '/provider';
  // Every Agency may raise its own tickets; the hotel inbox still needs the ticket grant.
  const hotelInbox = actorType !== 'AGENCY' || !permissionCodes || permissionCodes.includes('admin.ticket.read');
  const ownOnly = actorType === 'AGENCY' && !hotelInbox;
  const { inbox, route } = ticketWorkspace(view, ownOnly);
  const own = route.kind === 'list' ? route.own : actorType === 'AGENCY' && route.accommodationId === null;
  const [draft, setDraft] = useState({ dirty: false, busy: false });
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const discardDraft = useRef<() => void>(() => {});
  const reportDraft = useCallback((dirty: boolean, busy: boolean, discard: () => void) => {
    discardDraft.current = discard;
    setDraft({ dirty, busy });
  }, []);
  const navigate = (path: string) => {
    if (draft.busy || path === basePath + '/tickets' + (view ? '/' + view : '')) return;
    if (draft.dirty) {
      setPendingPath(path);
      return;
    }
    setDraft({ dirty: false, busy: false });
    onNavigate(path);
  };
  const inboxPath = (mine: boolean) => basePath + '/tickets/inbox' + (mine ? '/mine' : '');
  const thread =
    route.kind === 'thread' ? (
      <SupportThread
        key={`${route.accommodationId}/${route.id}`}
        client={client}
        sessionScope={sessionScope}
        getScope={getScope}
        actorType={actorType}
        actorId={actorId}
        permissionCodes={permissionCodes}
        accommodationId={route.accommodationId}
        id={route.id}
        embedded={inbox}
        onDraftChange={reportDraft}
        onBack={() => navigate(inbox ? inboxPath(own) : listPath(own))}
        onHotelOpen={
          route.accommodationId !== null && (!permissionCodes || permissionCodes.includes('admin.client.read'))
            ? () => navigate(basePath + '/clients/' + encodeURIComponent(route.accommodationId!))
            : undefined
        }
      />
    ) : (
      <Text muted>{t('Chọn ticket để xem hội thoại.')}</Text>
    );

  const listPath = (own: boolean) => basePath + '/tickets' + (own ? '/mine' : '');

  const scopeControls = actorType === 'AGENCY' && hotelInbox && (inbox || route.kind === 'list') && (
    <XStack width={172} flexShrink={0}>
      <SelectPopover
        searchable={false}
        accessibilityLabel={t('Ticket hỗ trợ')}
        value={own ? 'mine' : 'hotels'}
        disabled={draft.busy}
        options={[
          { value: 'hotels', label: t('Hỗ trợ khách sạn') },
          { value: 'mine', label: t('Yêu cầu của tôi') },
        ]}
        onValueChange={(value) => navigate(inbox ? inboxPath(value === 'mine') : listPath(value === 'mine'))}
      />
    </XStack>
  );
  const modeControls = (
    <XStack marginLeft="auto" maxWidth="100%" gap={8} alignItems="center" flexWrap="wrap">
      <ViewSwitcher
        label={t('Kiểu hiển thị ticket')}
        value={inbox ? 'inbox' : 'list'}
        disabled={draft.busy}
        options={[
          { value: 'list', label: t('Danh sách'), icon: ListChecks },
          { value: 'inbox', label: t('Hộp thư'), icon: Mail },
        ]}
        onValueChange={(value) => navigate(value === 'inbox' ? inboxPath(own) : listPath(own))}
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
      {!inbox && route.kind === 'thread' && modeControls}
      {!inbox && route.kind === 'thread' ? (
        thread
      ) : (
        <>
          <SupportInbox
            key={own ? 'mine' : 'hotels'}
            compact={inbox}
            selectedId={route.kind === 'thread' ? route.id : undefined}
            thread={thread}
            toolbarEnd={
              <XStack gap={12} flexWrap="wrap" alignItems="center">
                {scopeControls}
                {modeControls}
              </XStack>
            }
            actorType={actorType}
            permissionCodes={permissionCodes}
            client={client}
            sessionScope={sessionScope}
            getScope={getScope}
            accommodationId={own ? null : undefined}
            onOpen={(h, id) =>
              navigate(
                basePath +
                  '/tickets/' +
                  (inbox ? 'inbox/' : '') +
                  (h === null ? 'agency' : encodeURIComponent(h)) +
                  '/' +
                  encodeURIComponent(id),
              )
            }
          />
        </>
      )}
    </YStack>
  );
}
