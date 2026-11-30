import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadFailedState, ToastNotice, StatusPill, Text, XStack, YStack } from '@di/ui';
import { CardActionsMenu, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney } from '@repo/shared/lib';
import { voucherCollectionQueryOptions, voucherState, type Voucher, type VoucherState } from '@repo/entities/pricing';
import { manageVoucherMutations } from '@repo/features/manage-voucher';
import { useConsoleText } from '@/shared/i18n';
import { formatDate, requestError } from '@/shared/lib';
import { VoucherEditor } from './voucher-editor';

const stateLabels: Readonly<Record<VoucherState, string>> = {
  ACTIVE: 'Đang áp dụng',
  PAUSED: 'Tạm dừng',
  NOT_STARTED: 'Chưa bắt đầu',
  EXPIRED: 'Đã hết hạn',
  USED_UP: 'Hết lượt dùng',
};
const stateTone = (state: VoucherState) =>
  state === 'ACTIVE' ? 'success' : state === 'PAUSED' ? 'danger' : state === 'NOT_STARTED' ? 'info' : 'neutral';

/** Vouchers of the hotel. There is no delete: a voucher is switched off, which keeps its usage history. */
export function VouchersPanel({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  rights,
  creating,
  onCloseCreation,
}: {
  creating: boolean;
  onCloseCreation: () => void;
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  rights: { create: boolean; update: boolean };
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const vouchers = useQuery(voucherCollectionQueryOptions({ client, sessionScope, accommodationId }));
  const mutations = manageVoucherMutations({ client, queryClient, sessionScope, accommodationId });
  const create = useMutation(mutations.create);
  const update = useMutation(mutations.update);
  const toggle = useMutation(mutations.setActive);
  const [editing, setEditing] = useState<Voucher>();
  const editor = creating && rights.create ? null : editing;
  const busy = create.isPending || update.isPending || toggle.isPending;
  const money = (amount: number) => formatMoney(amount, intl);
  const now = Date.now();
  const day = (instant: string | null) => (instant ? formatDate(instant, intl, timeZone) : '…');
  const open = (voucher: Voucher) => {
    create.reset();
    update.reset();
    setEditing(voucher);
  };
  const closeEditor = () => {
    setEditing(undefined);
    onCloseCreation();
    create.reset();
    update.reset();
  };
  const saveError = create.error ?? update.error;
  return (
    <section className={surface.list} aria-label={t('Voucher')}>
      {toggle.error && (
        <ToastNotice tone="error" eventKey={toggle.error}>
          {message(requestError(toggle.error))}
        </ToastNotice>
      )}
      {vouchers.isError ? (
        <>
          <ToastNotice
            action={{ label: t('Thử lại'), onPress: () => void vouchers.refetch() }}
            eventKey={vouchers.error}
          >
            {message(requestError(vouchers.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được voucher.')} onRetry={() => void vouchers.refetch()} />
        </>
      ) : vouchers.isPending ? (
        <Text muted>{t('Đang tải voucher…')}</Text>
      ) : vouchers.data.length === 0 ? (
        <Text muted>{t('Chưa có voucher nào.')}</Text>
      ) : (
        <div className={surface.tableFlat}>
          <DataTable
            fit
            appearance="flat"
            label={t('Mã, Mức giảm, Điều kiện, Hiệu lực, Đã dùng, Trạng thái, Thao tác')}
            rows={vouchers.data}
            rowKey={(voucher) => voucher.id}
            columns={[
              {
                key: 'code',
                title: t('Mã'),
                width: 150,
                render: (voucher) => <Text fontWeight="600">{voucher.code}</Text>,
              },
              {
                key: 'value',
                title: t('Mức giảm'),
                width: 170,
                render: (voucher) => (
                  <YStack gap={2}>
                    <Text>{voucher.type === 'PERCENT' ? `${voucher.value}%` : money(voucher.value)}</Text>
                    {voucher.type === 'PERCENT' && voucher.maxDiscount > 0 && (
                      <Text muted fontSize={12}>
                        {t('Tối đa {0}', money(voucher.maxDiscount))}
                      </Text>
                    )}
                  </YStack>
                ),
              },
              {
                key: 'minSpend',
                title: t('Điều kiện'),
                width: 170,
                render: (voucher) => (
                  <Text>{voucher.minSpend > 0 ? t('Đơn từ {0}', money(voucher.minSpend)) : t('Không yêu cầu')}</Text>
                ),
              },
              {
                key: 'validity',
                title: t('Hiệu lực'),
                width: 200,
                render: (voucher) => (
                  <Text>
                    {voucher.validFrom || voucher.validTo
                      ? `${day(voucher.validFrom)} – ${day(voucher.validTo)}`
                      : t('Không giới hạn thời gian')}
                  </Text>
                ),
              },
              {
                key: 'used',
                title: t('Đã dùng'),
                width: 110,
                align: 'right',
                render: (voucher) => (
                  <Text>{voucher.quota > 0 ? `${voucher.usedCount}/${voucher.quota}` : voucher.usedCount}</Text>
                ),
              },
              {
                key: 'status',
                title: t('Trạng thái'),
                width: 140,
                render: (voucher) => {
                  const state = voucherState(voucher, now);
                  return (
                    <StatusPill compact tone={stateTone(state)}>
                      {t(stateLabels[state])}
                    </StatusPill>
                  );
                },
              },
              ...(rights.update
                ? [
                    {
                      key: 'actions',
                      title: t('Thao tác'),
                      width: 90,
                      align: 'right' as const,
                      render: (voucher: Voucher) => (
                        <XStack justifyContent="flex-end">
                          <CardActionsMenu
                            label={t('Tùy chọn voucher {0}', voucher.code)}
                            width={200}
                            options={[
                              { label: t('Chỉnh sửa'), onSelect: () => open(voucher) },
                              {
                                label: voucher.isActive ? t('Tạm dừng voucher') : t('Áp dụng lại'),
                                destructive: voucher.isActive,
                                separatorBefore: true,
                                onSelect: () => {
                                  if (busy) return;
                                  toggle.reset();
                                  toggle.mutate({ voucher, active: !voucher.isActive });
                                },
                              },
                            ]}
                          />
                        </XStack>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
      {editor !== undefined && (
        <VoucherEditor
          key={editor?.id ?? 'new'}
          voucher={editor}
          timeZone={timeZone}
          busy={busy}
          failure={saveError ?? undefined}
          onClose={() => !busy && closeEditor()}
          onSave={(code, terms) => {
            const done = { onSuccess: closeEditor };
            if (editor) update.mutate({ voucher: editor, terms }, done);
            else create.mutate({ code, terms }, done);
          }}
        />
      )}
    </section>
  );
}
