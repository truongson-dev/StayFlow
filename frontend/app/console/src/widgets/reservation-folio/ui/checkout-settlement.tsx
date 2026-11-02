import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Check, Clock, Clipboard, LoadFailedState, Text, XStack, YStack } from '@di/ui';
import { ChoiceField, DesktopOverlayActions } from '@di/ui/desktop.web';
import { RecordSummary } from '@di/ui/record-detail.web';
import {
  amountToCollect,
  folioBreakdown,
  folioRoomIds,
  stayFoliosQueryOptions,
  type FolioAccount,
} from '@repo/entities/folio';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { checkoutAccounts, nextCheckoutAccount } from '../lib/checkout-accounts';
import { accountTitle } from '../lib/folio-view';
import { useFolioRooms } from '../lib/use-folio-rooms';
import { folioActionPermissions } from './folio-account';
import { FolioMoneyDialog, type FolioMoneyAction } from './folio-money-dialog';
import { FolioStatementDialog } from './folio-statement-dialog';
import { PendingServiceCashNotice } from './pending-service-cash-notice';
import type { ReservationFolioDependencies } from './reservation-folio-dialog';

const chargeLabels = {
  ROOM: 'Tiền phòng',
  DISCOUNT: 'Giảm giá',
  SURCHARGE: 'Phụ thu',
  SERVICE: 'Dịch vụ & phí phát sinh',
  CANCELLATION_FEE: 'Phí hủy',
  ADJUSTMENT: 'Điều chỉnh',
} as const;

/** Checkout keeps its place while the existing money dialog handles settlement, one account at a time. */
export function CheckoutSettlement({
  dependencies,
  stay,
  folioId,
  wholeBooking = false,
  can,
  onPending,
  required: requestedRequired,
  busy,
  onSettled,
  billHeading,
  billDetails,
  timeZone,
  onPrinted,
  onOpenServices,
}: {
  dependencies: ReservationFolioDependencies;
  stay: { id: string; bookingId: string | null };
  /** The account the server settles next for this departure. */
  folioId?: string | null;
  wholeBooking?: boolean;
  can: (permission: string) => boolean;
  onPending: (pending: boolean) => void;
  required: boolean;
  busy: boolean;
  onSettled: () => void;
  onPrinted?: () => void | Promise<void>;
  billHeading: string;
  billDetails: readonly { label: string; value: string }[];
  timeZone: string;
  onOpenServices?: (id: string) => void;
}) {
  const { t, intl } = useConsoleText();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [dialog, setDialog] = useState<FolioMoneyAction>();
  const [selected, setSelected] = useState<string>();
  const query = useQuery({
    ...stayFoliosQueryOptions(dependencies.client, dependencies.sessionScope, dependencies.accommodationId, stay),
    enabled: can('billing.folio.read'),
  });
  const roomOf = useFolioRooms(dependencies, query.data ? folioRoomIds(query.data) : [], can);
  if (!can('billing.folio.read'))
    return (
      <Text muted>
        {t(
          requestedRequired
            ? 'Liên hệ người có quyền thanh toán để xử lý chi phí.'
            : 'Hệ thống đã kiểm tra điều kiện thanh toán.',
        )}
      </Text>
    );
  if (query.isError)
    return <LoadFailedState message={t('Chưa tải được chi phí.')} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Text muted>{t('Đang tải chi phí…')}</Text>;
  const accounts = checkoutAccounts(query.data, stay.id, wholeBooking);
  const account = accounts.find(({ folio }) => folio.id === selected) ?? nextCheckoutAccount(accounts, folioId);
  if (!account)
    return <LoadFailedState message={t('Lưu trú không thuộc chi phí này.')} onRetry={() => void query.refetch()} />;
  const { folio } = account;
  const pendingCash = folio.pendingCashAmount ?? 0;
  const awaitingHandover = folio.balance >= 0 && pendingCash > 0 && amountToCollect(folio) === 0;
  const moneyBusy = busy || query.isFetching;
  const titleOf = (shown: FolioAccount) => accountTitle(shown, roomOf, t);
  // Of one room's accounts only the one the server names has to be settled before that room leaves.
  const required = wholeBooking ? folio.balance !== 0 : requestedRequired && folio.id === folioId;
  const refreshSettlement = () => {
    void query.refetch();
    onSettled();
  };
  const open = folio.status === 'OPEN';
  const allowed = (action: FolioMoneyAction) => can(folioActionPermissions[action]);
  const extras = folio.charges
    .filter((charge) => charge.type === 'EXTRA')
    .reduce((total, charge) => total + charge.amount, 0);
  const chargeRows = folioBreakdown(folio).flatMap(({ group, amount }) =>
    group === 'SERVICE'
      ? [
          ...(amount - extras !== 0 ? [{ label: t('Dịch vụ'), value: formatMoney(amount - extras, intl) }] : []),
          ...(extras !== 0 ? [{ label: t('Phí phát sinh'), value: formatMoney(extras, intl) }] : []),
        ]
      : [{ label: t(chargeLabels[group]), value: formatMoney(amount, intl) }],
  );
  const balanceRow = {
    label: t(folio.balance < 0 ? 'Cần hoàn lại' : 'Khách còn phải trả'),
    value: formatMoney(folio.balance < 0 ? -folio.balance : amountToCollect(folio), intl),
    emphasis: true,
  };
  const summaryRows = [
    ...chargeRows,
    ...(folio.vat !== 0 ? [{ label: t('Thuế VAT'), value: formatMoney(folio.vat, intl) }] : []),
    { label: t('Tổng cộng'), value: formatMoney(folio.total, intl), emphasis: true },
    { label: t('Đã ghi nhận thanh toán'), value: formatMoney(folio.paid, intl) },
    ...(pendingCash > 0
      ? [{ label: t('Khách đã trả cho buồng phòng (chờ bàn giao)'), value: formatMoney(pendingCash, intl) }]
      : []),
  ];
  const statusColor = required
    ? '$operationsWarningTextThemed'
    : folio.balance === 0
      ? '$operationsSuccessTextThemed'
      : '$muted';
  return (
    <YStack gap={16}>
      {accounts.length > 1 && (
        <ChoiceField
          label={t('Chi phí cần xử lý')}
          value={folio.id}
          disabled={busy}
          options={accounts.map((shown) => ({
            value: shown.folio.id,
            label:
              shown.folio.balance < 0
                ? t('{0} · Cần hoàn lại {1}', titleOf(shown), formatMoney(-shown.folio.balance, intl))
                : t('{0} · Còn phải thu {1}', titleOf(shown), formatMoney(amountToCollect(shown.folio), intl)),
          }))}
          onValueChange={(value) => {
            setDialog(undefined);
            setDetailsOpen(false);
            setSelected(value);
          }}
        />
      )}
      <Text muted fontSize={13}>
        {titleOf(account)}
      </Text>
      <RecordSummary appearance="flat" rows={summaryRows} balance={balanceRow} />
      <PendingServiceCashNotice
        account={account}
        roomLabel={(id) => t('Phòng {0}', roomOf(id)?.roomCode ?? '—')}
        onOpenServices={can('inventory.service_order.read') ? onOpenServices : undefined}
      />
      <XStack
        padding={12}
        gap={8}
        alignItems="center"
        borderRadius={8}
        backgroundColor={
          required
            ? '$operationsWarningSurfaceThemed'
            : folio.balance === 0
              ? '$operationsSuccessSurfaceThemed'
              : '$subtle'
        }
      >
        {required ? (
          <Clock size={18} color="$operationsWarningTextThemed" />
        ) : folio.balance === 0 ? (
          <Check size={18} color={statusColor} />
        ) : (
          <Clipboard size={18} color={statusColor} />
        )}
        <Text fontSize={13} fontWeight="600" color={statusColor}>
          {t(
            awaitingHandover
              ? 'Khách đã trả đủ, chờ bàn giao'
              : required
                ? folio.balance < 0
                  ? 'Chờ hoàn tiền'
                  : 'Chờ thanh toán'
                : folio.balance === 0
                  ? 'Đã xử lý thanh toán'
                  : 'Chưa cần thu chi phí này lúc này',
          )}
        </Text>
      </XStack>
      <Button intent="link" alignSelf="flex-start" onPress={() => setDetailsOpen(true)}>
        <Clipboard size={18} />
        {t('Xem chi tiết bill')}
      </Button>
      <XStack alignItems="center" justifyContent="space-between" gap={12} flexWrap="wrap">
        {required && (
          <Text muted fontSize={12} flex={1}>
            {t(
              awaitingHandover
                ? 'Nhận tiền từ buồng phòng để tiếp tục. Khách không cần trả thêm.'
                : folio.balance < 0
                  ? 'Hoàn tiền cho khách để tiếp tục.'
                  : 'Thu đủ số tiền còn lại để tiếp tục.',
            )}
          </Text>
        )}
        {required && open && folio.balance > 0 && allowed('receivable') && (
          <Button
            intent="link"
            disabled={moneyBusy || pendingCash > 0}
            alignSelf="flex-end"
            onPress={() => setDialog('receivable')}
          >
            {t('Chuyển cho bên khác trả…')}
          </Button>
        )}
      </XStack>
      <DesktopOverlayActions>
        <Button intent="outline" disabled={busy} onPress={() => setDetailsOpen(true)}>
          {t('In bill')}
        </Button>
        {required && (
          <>
            {folio.balance === 0 ? (
              <Button disabled={busy} onPress={refreshSettlement}>
                {t('Cập nhật tình trạng thanh toán')}
              </Button>
            ) : (
              <Button
                disabled={
                  moneyBusy ||
                  !open ||
                  !allowed(folio.balance < 0 ? 'refund' : 'payment') ||
                  (folio.balance > 0 && amountToCollect(folio) === 0)
                }
                onPress={() => setDialog(folio.balance < 0 ? 'refund' : 'payment')}
              >
                {t(folio.balance < 0 ? 'Hoàn tiền' : 'Thu tiền')}
              </Button>
            )}
          </>
        )}
      </DesktopOverlayActions>
      {detailsOpen && (
        <FolioStatementDialog
          dependencies={dependencies}
          account={account}
          accounts={query.data.folios}
          accountLabel={titleOf(account)}
          roomOf={roomOf}
          heading={billHeading}
          details={billDetails}
          updatedAt={query.dataUpdatedAt}
          timeZone={timeZone}
          can={can}
          busy={busy}
          onClose={() => setDetailsOpen(false)}
          onPrinted={onPrinted}
        />
      )}
      {dialog && open && allowed(dialog) && (
        <FolioMoneyDialog
          prefill
          onSuccess={refreshSettlement}
          action={dialog}
          dependencies={dependencies}
          account={account}
          accountLabel={titleOf(account)}
          roomId={stay.id}
          roomLabel={(id) => t('Phòng {0}', roomOf(id)?.roomCode ?? '—')}
          onPending={onPending}
          refreshing={query.isFetching}
          onOpenServices={can('inventory.service_order.read') ? onOpenServices : undefined}
          onClose={() => {
            setDialog(undefined);
            void query.refetch();
          }}
        />
      )}
    </YStack>
  );
}
