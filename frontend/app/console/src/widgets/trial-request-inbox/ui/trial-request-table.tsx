import { ConsoleDataView as DataView } from '@/shared/ui';

import type { ReactNode } from 'react';
import { Button, Text, YStack, StatusPill } from '@di/ui';
import type { TrialRequest, TrialRequestStatus } from '@repo/entities/trial-request';
import { formatPhone } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { trialRequestCancelReasonLabels } from '../model/presentation';
const tones = { OPEN: 'info', CLAIMED: 'warning', COMPLETED: 'success', CANCELLED: 'neutral' } as const;
const when = formatDateTime;
export function TrialRequestTable({
  pageRows,
  filtered,
  statuses,
  actorId,
  renderActions,
  onSelect,
}: {
  pageRows: TrialRequest[];
  filtered: boolean;
  statuses: Record<TrialRequestStatus, string>;
  actorId: string;
  renderActions(r: TrialRequest): ReactNode;
  onSelect(id: string): void;
}) {
  const { t, intl } = useConsoleText();
  return (
    <DataView
      kind="list"
      table={{
        filtered: filtered,
        emptyMessage: t('Chưa có đăng ký dùng thử.'),
        fit: true,
        // The enclosing shared table slot already owns the inset frame.
        appearance: 'flat',
        label: t('Đăng ký dùng thử'),
        rows: pageRows,
        rowKey: (r) => r.id,
        columns: [
          {
            key: 'customer',
            title: t('Khách'),
            width: 160,
            minWidth: 136,
            render: (r) => (
              <YStack gap={4} minWidth={0}>
                <Button
                  intent="link"
                  height="auto"
                  padding={0}
                  justifyContent="flex-start"
                  onPress={() => onSelect(r.id)}
                >
                  <Text
                    color="$primary"
                    fontSize={14}
                    style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'left' }}
                  >
                    {r.fullName}
                  </Text>
                </Button>
                <Text muted fontSize={12} numberOfLines={1}>
                  {r.code}
                </Text>
              </YStack>
            ),
          },
          {
            key: 'contact',
            title: t('Liên hệ'),
            width: 180,
            minWidth: 160,
            render: (r) =>
              r.phone === null ? (
                <Text muted fontSize={13}>
                  {t('Đã ẩn')}
                </Text>
              ) : (
                <YStack gap={4} minWidth={0}>
                  <Text fontSize={14} style={{ overflowWrap: 'anywhere' }}>
                    {formatPhone(r.phone)}
                  </Text>
                  <Text muted fontSize={12} style={{ overflowWrap: 'anywhere' }}>
                    {r.email}
                  </Text>
                </YStack>
              ),
          },
          {
            key: 'need',
            title: t('Nhu cầu'),
            width: 220,
            minWidth: 160,
            render: (r) => (
              <YStack gap={4} minWidth={0}>
                <Text fontSize={14} numberOfLines={2} lineHeight={20}>
                  {r.need}
                </Text>
              </YStack>
            ),
          },
          {
            key: 'status',
            title: t('Trạng thái'),
            width: 140,
            minWidth: 140,
            // The backend sends the cancel reason only to Admin and the holding Agency.
            render: (r) => (
              <YStack gap={4} minWidth={0} alignItems="flex-start">
                <StatusPill compact tone={tones[r.status]}>
                  {t(statuses[r.status])}
                </StatusPill>
                {r.cancelReason && (
                  <Text muted fontSize={12} numberOfLines={1}>
                    {t(trialRequestCancelReasonLabels[r.cancelReason])}
                  </Text>
                )}
              </YStack>
            ),
          },
          {
            key: 'agency',
            title: t('Đối tác nhận'),
            width: 160,
            minWidth: 124,
            render: (r) =>
              r.claimedByAgencyId === null ? (
                <Text muted fontSize={14}>
                  —
                </Text>
              ) : (
                <YStack gap={4} minWidth={0}>
                  <Text fontSize={14} style={{ overflowWrap: 'anywhere' }}>
                    {r.claimedByAgencyName ?? '—'}
                  </Text>
                  {(r.canHandle ?? r.claimedByAgencyId === actorId) && (
                    <Text muted fontSize={12}>
                      {t('Bạn đang phụ trách')}
                    </Text>
                  )}
                </YStack>
              ),
          },
          {
            key: 'created',
            title: t('Gửi lúc'),
            minWidth: 128,
            width: 140,
            render: (r) => (
              <Text fontSize={12} numberOfLines={1}>
                {when(r.createdAt, intl)}
              </Text>
            ),
          },
          {
            key: 'actions',
            title: t('Thao tác'),
            width: 96,
            minWidth: 96,
            align: 'right',
            // Claiming is a race, so it stays one press away; the follow-ups sit in the row menu.
            render: renderActions,
          },
        ],
      }}
    />
  );
}
