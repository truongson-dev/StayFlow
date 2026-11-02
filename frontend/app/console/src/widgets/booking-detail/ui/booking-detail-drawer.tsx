import { useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  StatusPill,
  Text,
  XStack,
  YStack,
  Bed,
  Clipboard,
  ClipboardPen,
  Phone,
  TriangleAlert,
  User,
  Wallet,
  ArrowRight,
} from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import {
  RecordCard,
  RecordFields,
  RecordIdentity,
  RecordRange,
  RecordSection,
  RecordSummary,
  RecordToolbar,
  type RecordField,
  type RecordSummaryRow,
} from '@di/ui/record-detail.web';
import type { HttpClient } from '@repo/shared/api';
import { erasedPersonLabel, formatMoney } from '@repo/shared/lib';
import {
  bookingContactGuest,
  bookingQueryOptions,
  bookingRoomStatusLabels,
  bookingSourceLabels,
  bookingStatusLabels,
} from '@repo/entities/booking';
import { amountToCollect, folioBreakdown, folioQueryOptions } from '@repo/entities/folio';
import { useConsoleText } from '@/shared/i18n';
import { bookingRoomStatusTone, bookingStatusTone, formatDateTime, ratePlanLabel, requestError } from '@/shared/lib';
import { folioGroupLabels, roomGuests } from '../lib/booking-view';

/** Booking owns the data and workflows; DiUI owns the reusable, responsive record presentation. */
export function BookingDetailDrawer({
  client,
  sessionScope,
  accommodationId,
  bookingId,
  timeZone,
  roomTypeName = (id) => id,
  onClose,
  onCheckIn,
  onCheckOut,
  onEdit,
  onOpenReservation,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  bookingId: string;
  timeZone: string;
  roomTypeName?: (id: string) => string;
  onClose: () => void;
  onCheckIn?: () => void;
  onCheckOut?: () => void;
  onEdit?: () => void;
  onOpenReservation?: (reservationId: string) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const booking = useQuery(bookingQueryOptions(client, sessionScope, accommodationId, bookingId));
  const folio = useQuery({
    ...folioQueryOptions(client, sessionScope, accommodationId, bookingId),
    enabled: booking.data?.folio != null,
  });
  const time = (instant: string | null) => formatDateTime(instant, intl, timeZone);
  const money = (amount: number) => formatMoney(amount, intl);
  const data = booking.data;
  const totals = folio.data ?? (data?.folio && { ...data.folio, subtotal: data.folio.total - data.folio.vat });
  const priced = data?.roomsTotal != null;
  const groups = folio.data ? folioBreakdown(folio.data) : [];
  const financialRows: RecordSummaryRow[] = groups.map(({ group, amount }) => ({
    label: t(folioGroupLabels[group]),
    value: money(amount),
  }));
  if (!folio.data && data?.roomsTotal != null)
    financialRows.push({ label: t('Tiền phòng'), value: money(data.roomsTotal) });
  if (totals) {
    if (totals.vat !== 0) {
      // A sole charge group already states the subtotal; mixed charges retain the explicit reconciliation row.
      if (groups.length !== 1 || groups[0]?.amount !== totals.subtotal)
        financialRows.push({ label: t('Tạm tính'), value: money(totals.subtotal) });
      financialRows.push({ label: t('Thuế VAT'), value: money(totals.vat) });
    }
    financialRows.push(
      { label: t('Tổng'), value: money(totals.total), emphasis: true },
      { label: t('Đã ghi nhận thanh toán'), value: money(totals.paid) },
    );
    const pendingCash = folio.data?.pendingCashAmount ?? 0;
    if (pendingCash > 0)
      financialRows.push({ label: t('Khách đã trả cho buồng phòng (chờ bàn giao)'), value: money(pendingCash) });
  }
  if (data?.depositTarget != null)
    financialRows.push({ label: t('Tiền cọc đề nghị'), value: money(data.depositTarget) });
  const extraFields: RecordField[] = data
    ? [
        ...(data.voucherCode ? [{ label: t('Voucher'), value: data.voucherCode }] : []),
        ...(data.holdExpiresAt ? [{ label: t('Giữ chỗ đến'), value: time(data.holdExpiresAt) }] : []),
        ...(data.cancelReason ? [{ label: t('Lý do hủy'), value: data.cancelReason, wide: true }] : []),
      ]
    : [];
  const contactName = (guest: { fullName: string | null; erased: boolean }) => {
    const label = bookingContactGuest(guest);
    return label.name ?? (label.erased ? message(erasedPersonLabel) : '—');
  };
  const contact = (guest: { fullName: string | null; phone?: string | null; erased: boolean }) => (
    <RecordIdentity
      name={contactName(guest)}
      detail={
        guest.phone ? (
          <XStack gap={6} alignItems="center">
            <Phone size={14} color="$actionMutedThemed" />
            <Text fontSize={14} color="$actionMutedThemed">
              {guest.phone}
            </Text>
          </XStack>
        ) : undefined
      }
    />
  );
  const sameGuest = !!data?.stayingGuest && data.stayingGuest.guestId === data.booker.guestId;
  const editable = !!data && ['HOLD', 'CONFIRMED', 'CHECKED_IN'].includes(data.status);
  const canEdit = !!onEdit && editable;
  const canCheckIn = !!onCheckIn && editable && !!data?.rooms.some((room) => room.status === 'PENDING');
  const actions =
    canEdit || canCheckIn ? (
      <>
        {canEdit && (
          <Button intent="outline" compactAction onPress={onEdit}>
            <ClipboardPen size={16} color="$actionTextThemed" />
            {t('Sửa đặt phòng')}
          </Button>
        )}
        {canCheckIn && (
          <Button compactAction onPress={onCheckIn}>
            {t('Nhận phòng thủ công')}
          </Button>
        )}
      </>
    ) : undefined;
  return (
    <DesktopOverlay
      size="detail"
      showClose
      title={data?.code ?? t('Chi tiết đặt phòng')}
      label={data ? t('Đặt phòng {0}', data.code) : t('Chi tiết đặt phòng')}
      eyebrow={t('Đặt phòng')}
      contentGap={0}
      onClose={onClose}
      footer={
        onCheckOut && data?.status === 'CHECKED_IN' ? (
          <Button onPress={onCheckOut}>{t('Trả toàn bộ đặt phòng')}</Button>
        ) : undefined
      }
      headerContent={
        data && (
          <RecordToolbar
            meta={
              <>
                <StatusPill tone={bookingStatusTone(data.status)}>
                  {message(bookingStatusLabels[data.status])}
                </StatusPill>
                <StatusPill tone="neutral">{message(bookingSourceLabels[data.source])}</StatusPill>
              </>
            }
            actions={actions}
          />
        )
      }
    >
      {booking.isPending && <Text muted>{t('Đang tải đặt phòng…')}</Text>}
      {booking.isError && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void booking.refetch() }} eventKey={booking.error}>
            {message(requestError(booking.error))}
          </ToastNotice>
          {!data && <LoadFailedState message={t('Chưa tải được đặt phòng.')} onRetry={() => void booking.refetch()} />}
        </>
      )}
      {data && (
        <>
          <YStack paddingBottom={20}>
            <RecordRange
              from={{ label: t('Nhận phòng'), value: time(data.checkIn) }}
              to={{ label: t('Trả phòng'), value: time(data.checkOut) }}
            />
          </YStack>
          <RecordSection
            title={t('Thông tin khách')}
            icon={<User size={20} color="$actionTextThemed" />}
            aside={sameGuest ? t('Người đặt cũng lưu trú') : undefined}
            inset
          >
            <RecordFields
              items={[
                { label: t('Khách đặt'), value: contact(data.booker), wide: !data.stayingGuest || sameGuest },
                ...(data.stayingGuest && !sameGuest
                  ? [{ label: t('Người lưu trú'), value: contact(data.stayingGuest) }]
                  : []),
              ]}
            />
          </RecordSection>
          <RecordSection
            title={t('Phòng trong đặt phòng')}
            icon={<Bed size={20} color="$actionTextThemed" />}
            aside={t('{0} phòng', data.rooms.length)}
          >
            <YStack gap={12} minWidth={0}>
              {data.rooms.map((room) => (
                <RecordCard
                  key={room.id}
                  title={roomTypeName(room.roomTypeId)}
                  label={`${room.roomCode ?? t('Chưa xếp')} · ${roomTypeName(room.roomTypeId)}`}
                  leading={<Bed size={20} color="$actionTextThemed" />}
                  subtitle={
                    room.roomCode ? (
                      t('Phòng {0}', room.roomCode)
                    ) : (
                      <XStack gap={5} alignItems="center">
                        <TriangleAlert size={15} color="$actionWarningTextThemed" />
                        <Text fontSize={13} fontWeight="500" color="$actionWarningTextThemed">
                          {t('Chưa xếp phòng')}
                        </Text>
                      </XStack>
                    )
                  }
                  status={
                    <StatusPill compact tone={bookingRoomStatusTone(room.status)}>
                      {message(bookingRoomStatusLabels[room.status])}
                    </StatusPill>
                  }
                  actions={
                    room.reservationId && onOpenReservation && ['IN_HOUSE', 'CHECKED_OUT'].includes(room.status) ? (
                      <Button
                        intent="ghost"
                        compactAction
                        onPress={() => {
                          if (room.reservationId) onOpenReservation(room.reservationId);
                        }}
                      >
                        {t('Quản lý lưu trú')}
                        <ArrowRight size={16} color="$actionTextThemed" />
                      </Button>
                    ) : undefined
                  }
                  fields={[
                    { label: t('Gói giá'), value: ratePlanLabel(room.ratePlan, t) },
                    { label: t('Khách'), value: roomGuests(room, t) },
                    ...(priced
                      ? [
                          {
                            label: t('Thành tiền'),
                            value: room.roomTotal === null ? '—' : money(room.roomTotal),
                            figure: true,
                          },
                        ]
                      : []),
                  ]}
                />
              ))}
            </YStack>
          </RecordSection>
          {extraFields.length > 0 && (
            <RecordSection title={t('Thông tin bổ sung')}>
              <RecordFields items={extraFields} />
            </RecordSection>
          )}
          {data.note && (
            <RecordSection title={t('Ghi chú')} icon={<Clipboard size={20} color="$actionTextThemed" />} inset>
              <Text fontSize={14} lineHeight={21} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {data.note}
              </Text>
            </RecordSection>
          )}
          {(totals || priced) && (
            <RecordSection title={t('Chi phí')} icon={<Wallet size={20} color="$actionTextThemed" />}>
              {folio.isError && (
                <ToastNotice
                  action={{ label: t('Thử lại'), onPress: () => void folio.refetch() }}
                  eventKey={folio.error}
                >
                  {message(requestError(folio.error))}
                </ToastNotice>
              )}
              <RecordSummary
                rows={financialRows}
                balance={
                  totals
                    ? {
                        label: t(totals.balance < 0 ? 'Khoản dư cần xử lý' : 'Khách còn phải trả'),
                        value:
                          folio.isPending || folio.isError
                            ? '—'
                            : money(totals.balance < 0 ? -totals.balance : amountToCollect(totals)),
                      }
                    : undefined
                }
              />
            </RecordSection>
          )}
        </>
      )}
    </DesktopOverlay>
  );
}
