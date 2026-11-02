import { useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadFailedState, Text } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { RecordFields, RecordSection } from '@di/ui/record-detail.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney } from '@repo/shared/lib';
import { assistantRecordPermissions, type AssistantSource } from '@repo/entities/assistant';
import type { InventoryDocument } from '@repo/entities/inventory';
import type { Einvoice } from '@repo/entities/einvoice';
import { assistantRecordQueryOptions } from '@repo/features/view-assistant-record';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { recordContent } from '../lib/record-content';

/** Small read-only records, using Console queries and DiUI's existing record layout. */
export function AssistantRecordDrawer({
  client,
  sessionScope,
  accommodationId,
  source,
  timeZone,
  can,
  onClose,
  renderInvoice,
  renderDocument,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  source: AssistantSource;
  timeZone: string;
  can: (permission: string) => boolean;
  onClose: () => void;
  renderInvoice: (invoice: Einvoice) => ReactNode;
  renderDocument: (document: InventoryDocument, items: Map<string, { name: string }>) => ReactNode;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const permission = assistantRecordPermissions[source.type];
  const allowed = !!permission && can(permission) && source.accommodationId === accommodationId;
  const query = useQuery({
    ...assistantRecordQueryOptions(
      { queryClient, client, sessionScope, accommodationId, canReadInventoryItems: can('inventory.item.read') },
      source,
    ),
    enabled: allowed,
  });
  const content = useMemo(
    () =>
      query.data
        ? recordContent(
            query.data,
            { t, message },
            (value) => formatMoney(value, intl),
            (value) => formatDateTime(value, intl, timeZone),
          )
        : null,
    [query.data, t, message, intl, timeZone],
  );
  if (allowed && content?.kind === 'invoice') return renderInvoice(content.invoice);
  if (allowed && content?.kind === 'document') return renderDocument(content.document, content.items);
  return (
    <DesktopOverlay
      title={content?.kind === 'fields' ? content.title : t('Thông tin chi tiết')}
      size="record"
      showClose
      onClose={onClose}
    >
      {!allowed ? (
        <Text>{t('Bạn không có quyền xem thông tin này.')}</Text>
      ) : query.isError ? (
        <LoadFailedState message={t('Không tải được thông tin.')} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <Text muted>{t('Đang tải…')}</Text>
      ) : content?.kind === 'fields' ? (
        <RecordSection title={t('Thông tin')} divider={false}>
          <RecordFields items={content.fields} />
        </RecordSection>
      ) : null}
    </DesktopOverlay>
  );
}
