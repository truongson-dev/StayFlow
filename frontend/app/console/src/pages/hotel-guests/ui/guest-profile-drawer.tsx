import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { LoadFailedState, ToastNotice, Button, StatusPill, Text, YStack } from '@di/ui';
import { DesktopOverlay, Pagination } from '@di/ui/desktop.web';
import { RecordFields, RecordSection } from '@di/ui/record-detail.web';
import type { HttpClient } from '@repo/shared/api';
import { countryName, erasedPersonLabel, formatMoney, formatPhone } from '@repo/shared/lib';
import { guestQueryOptions } from '@repo/entities/guest';
import {
  bookingListQueryOptions,
  bookingSourceLabels,
  bookingStatusLabels,
  type BookingSummary,
} from '@repo/entities/booking';
import { useConsoleText } from '@/shared/i18n';
import { bookingStatusTone, contentColumnWidth, formatDate, requestError } from '@/shared/lib';

const STAYS_PAGE = 10;
/** Dot and padding of a compact status pill around its label (as in the booking detail drawer). */
const STATUS_PILL_CHROME_PX = 28;

/** Guest profile with the bookings they made; stays show only with `booking.booking.read`. */
export function GuestProfileDrawer({
  client,
  sessionScope,
  accommodationId,
  guestId,
  timeZone,
  canReadBookings,
  onOpenBooking,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  guestId: string;
  timeZone: string;
  canReadBookings: boolean;
  onOpenBooking: (bookingId: string) => void;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const [page, setPage] = useState(0);
  const profile = useQuery(guestQueryOptions(client, sessionScope, accommodationId, guestId));
  const stays = useQuery({
    ...bookingListQueryOptions(client, sessionScope, accommodationId, { guestId, page, size: STAYS_PAGE }),
    placeholderData: keepPreviousData,
    enabled: canReadBookings,
  });
  const date = (instant: string) => formatDate(instant, intl, timeZone);
  const guest = profile.data;
  // A deleted profile says so in place of each personal value; the nationality, a common field, stays.
  const personal = (value: string) => (guest?.erased ? message(erasedPersonLabel) : value);
  // Room prices come only with billing.folio.read (decision I9); without it the column is left out.
  const priced = !!stays.data?.items.some((booking) => booking.roomsTotal !== null);
  // C04: each column is at least as wide as its widest cell, so codes and dates never clip; the table scrolls instead.
  const rows = stays.data?.items ?? [];
  const width = (header: string, cells: string[], extra?: number) => contentColumnWidth(header, cells, { extra });
  return (
    <DesktopOverlay
      size="detail"
      showClose
      title={guest ? (guest.erased ? message(erasedPersonLabel) : guest.fullName) : t('Hồ sơ khách')}
      onClose={onClose}
    >
      {profile.isPending && <Text muted>{t('Đang tải hồ sơ khách…')}</Text>}
      {profile.isError && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void profile.refetch() }} eventKey={profile.error}>
            {message(requestError(profile.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được hồ sơ khách.')} onRetry={() => void profile.refetch()} />
        </>
      )}
      {guest && (
        <YStack gap={20} minWidth={0}>
          {/* #5: a guest profile is active unless someone stopped it; only the exception is worth a pill. */}
          {!guest.isActive && <StatusPill tone="neutral">{t('Ngừng hoạt động')}</StatusPill>}
          {guest.erased && (
            <Text muted>{t('Thông tin cá nhân của khách đã được xóa theo chính sách lưu trữ dữ liệu.')}</Text>
          )}
          <RecordSection title={t('Thông tin khách')} inset>
            <RecordFields
              items={[
                { label: t('Mã khách'), value: guest.code },
                { label: t('Số điện thoại'), value: personal(guest.phone ? formatPhone(guest.phone) : '—') },
                { label: t('Email'), value: personal(guest.email ?? '—') },
                { label: t('Quốc tịch'), value: countryName(guest.nationality, intl) ?? '—' },
                { label: t('Nguồn'), value: message(bookingSourceLabels[guest.source]) },
                { label: t('Nhãn'), value: guest.tags.length ? guest.tags.join(', ') : '—' },
                ...(guest.note ? [{ label: t('Ghi chú'), value: guest.note, wide: true }] : []),
              ]}
            />
          </RecordSection>
          {canReadBookings && (
            <RecordSection title={t('Lịch sử đặt phòng')}>
              {stays.isError ? (
                <>
                  <ToastNotice tone="error" eventKey={stays.error}>
                    {message(requestError(stays.error))}
                  </ToastNotice>
                  <LoadFailedState
                    message={t('Chưa tải được lịch sử đặt phòng.')}
                    onRetry={() => void stays.refetch()}
                  />
                </>
              ) : stays.isPending ? (
                <Text muted>{t('Đang tải đặt phòng…')}</Text>
              ) : stays.data.items.length === 0 && page === 0 ? (
                <Text muted>{t('Khách chưa có đặt phòng nào.')}</Text>
              ) : (
                <>
                  <DataTable
                    fit
                    appearance="soft"
                    label={
                      priced
                        ? t('Mã, Nhận phòng, Trả phòng, Tiền phòng, Trạng thái')
                        : t('Mã, Nhận phòng, Trả phòng, Trạng thái')
                    }
                    rows={stays.data.items}
                    rowKey={(booking) => booking.id}
                    columns={[
                      {
                        key: 'code',
                        title: t('Mã'),
                        width: 120,
                        minWidth: width(
                          t('Mã'),
                          rows.map((booking) => booking.code),
                        ),
                        render: (booking) => (
                          <Button intent="link" justifyContent="flex-start" onPress={() => onOpenBooking(booking.id)}>
                            {booking.code}
                          </Button>
                        ),
                      },
                      {
                        key: 'checkIn',
                        title: t('Nhận phòng'),
                        width: 120,
                        minWidth: width(
                          t('Nhận phòng'),
                          rows.map((booking) => date(booking.checkIn)),
                        ),
                        render: (booking) => <Text>{date(booking.checkIn)}</Text>,
                      },
                      {
                        key: 'checkOut',
                        title: t('Trả phòng'),
                        width: 120,
                        minWidth: width(
                          t('Trả phòng'),
                          rows.map((booking) => date(booking.checkOut)),
                        ),
                        render: (booking) => <Text>{date(booking.checkOut)}</Text>,
                      },
                      ...(priced
                        ? [
                            {
                              key: 'total',
                              title: t('Tiền phòng'),
                              width: 130,
                              minWidth: width(
                                t('Tiền phòng'),
                                rows.map((booking) =>
                                  booking.roomsTotal === null ? '—' : formatMoney(booking.roomsTotal, intl),
                                ),
                              ),
                              align: 'right' as const,
                              render: (booking: BookingSummary) => (
                                <Text>{booking.roomsTotal === null ? '—' : formatMoney(booking.roomsTotal, intl)}</Text>
                              ),
                            },
                          ]
                        : []),
                      {
                        key: 'status',
                        title: t('Trạng thái'),
                        width: 140,
                        minWidth: width(
                          t('Trạng thái'),
                          rows.map((booking) => message(bookingStatusLabels[booking.status])),
                          STATUS_PILL_CHROME_PX,
                        ),
                        render: (booking) => (
                          <StatusPill compact tone={bookingStatusTone(booking.status)}>
                            {message(bookingStatusLabels[booking.status])}
                          </StatusPill>
                        ),
                      },
                    ]}
                  />
                  <Pagination
                    page={page}
                    size={STAYS_PAGE}
                    hasNext={stays.data.hasNext}
                    disabled={stays.isFetching}
                    onPage={(next) => setPage(Math.max(0, next))}
                  />
                </>
              )}
            </RecordSection>
          )}
        </YStack>
      )}
    </DesktopOverlay>
  );
}
