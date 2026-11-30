import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { ConsoleSearchFilters as SearchFilters } from '@/shared/ui';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadFailedState, ToastNotice, Button, Input, Search, StatusPill, Text, XStack, YStack } from '@di/ui';
import { Pagination, SelectField, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { bookingSourceLabels } from '@repo/entities/booking';
import { guestListQueryOptions, guestSourceSchema, type GuestSource } from '@repo/entities/guest';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import { EditBookingDialog } from '@/widgets/manual-booking';
import { BookingDetailDrawer } from '@/widgets/booking-detail';
import { useConsoleText } from '@/shared/i18n';
import { erasedPersonLabel, formatPhone } from '@repo/shared/lib';
import { requestError } from '@/shared/lib';
import { GuestProfileDrawer } from './guest-profile-drawer';

const PAGE_SIZE = 20;

/** Guest directory of the hotel: server search and paging, a profile drawer and the guest's bookings. */
export function HotelGuestsPage({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  can,
  managedStays,
  onOpenReservation,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  can: (permission: string) => boolean;
  managedStays: boolean;
  onOpenReservation?: (reservationId: string) => void;
}) {
  const { t, message } = useConsoleText();
  const deps = { client, sessionScope, accommodationId };
  const [q, setQ] = useState('');
  const [source, setSource] = useState<GuestSource | ''>('');
  const [page, setPage] = useState(0);
  const [guestId, setGuestId] = useState<string>();
  const [bookingId, setBookingId] = useState<string>();
  const [editing, setEditing] = useState(false);
  const guests = useQuery(
    guestListQueryOptions(client, sessionScope, accommodationId, {
      q,
      source: source || undefined,
      page,
      size: PAGE_SIZE,
    }),
  );
  const types = useQuery({
    ...roomTypeCollectionQueryOptions(deps, { includeInactive: true }),
    enabled: !!bookingId && can('property.room_type.read'),
  });
  const filtering = !!(q.trim() || source);
  return (
    <YStack gap={16} minWidth={0}>
      <section className={surface.list} aria-label={t('Danh sách khách')}>
        <div data-console-toolbar="true" className={surface.toolbar}>
          <div data-console-toolbar="true" className={surface.toolbarRow}>
            <div className={surface.searchGroup}>
              <label className={`${surface.search} ${surface.searchWide}`}>
                <Search size={16} color="$muted" />
                <Input
                  appearance="embedded"
                  aria-label={t('Tìm tên, số điện thoại, email hoặc mã khách')}
                  placeholder={t('Tìm tên, số điện thoại, email hoặc mã khách…')}
                  value={q}
                  onChangeText={(value) => {
                    setQ(value);
                    setPage(0);
                  }}
                />
              </label>
              <SearchFilters label={t('Lọc')} closeLabel={t('Đóng')}>
                <div className={surface.filter}>
                  <SelectField
                    appearance="popover"
                    accessibilityLabel={t('Lọc theo nguồn')}
                    value={source}
                    onValueChange={(value) => {
                      setSource(value as GuestSource | '');
                      setPage(0);
                    }}
                    options={[
                      { value: '', label: t('Tất cả nguồn') },
                      ...guestSourceSchema.options.map((code) => ({
                        value: code,
                        label: message(bookingSourceLabels[code]),
                      })),
                    ]}
                  />
                </div>
              </SearchFilters>
            </div>
          </div>
        </div>
        {guests.isError ? (
          <>
            <ToastNotice action={{ label: t('Thử lại'), onPress: () => void guests.refetch() }} eventKey={guests.error}>
              {message(requestError(guests.error))}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được danh sách khách.')} onRetry={() => void guests.refetch()} />
          </>
        ) : guests.isPending ? (
          <Text muted>{t('Đang tải danh sách khách…')}</Text>
        ) : (
          <div className={surface.tableFlat}>
            <DataTable
              filtered={filtering}
              emptyMessage={t('Chưa có hồ sơ khách.')}
              fit
              appearance="flat"
              label={t('Khách, Mã khách, Số điện thoại, Email, Nguồn')}
              rows={guests.data.items}
              rowKey={(guest) => guest.id}
              columns={[
                {
                  key: 'name',
                  title: t('Khách'),
                  width: 220,
                  // #5: names start at the column edge; a stopped profile, the exception, carries a pill.
                  render: (guest) => (
                    <XStack gap={8} alignItems="center" flexWrap="wrap">
                      <Button intent="link" justifyContent="flex-start" onPress={() => setGuestId(guest.id)}>
                        {guest.erased ? (
                          <Text muted fontStyle="italic">
                            {message(erasedPersonLabel)}
                          </Text>
                        ) : (
                          guest.fullName
                        )}
                      </Button>
                      {!guest.isActive && (
                        <StatusPill compact tone="neutral">
                          {t('Ngừng hoạt động')}
                        </StatusPill>
                      )}
                    </XStack>
                  ),
                },
                { key: 'code', title: t('Mã khách'), width: 130, render: (guest) => <Text>{guest.code}</Text> },
                {
                  key: 'phone',
                  title: t('Số điện thoại'),
                  width: 150,
                  render: (guest) => (
                    <Text>
                      {guest.erased ? message(erasedPersonLabel) : guest.phone ? formatPhone(guest.phone) : '—'}
                    </Text>
                  ),
                },
                {
                  key: 'email',
                  title: t('Email'),
                  width: 220,
                  render: (guest) => (
                    <Text numberOfLines={1}>{guest.erased ? message(erasedPersonLabel) : (guest.email ?? '—')}</Text>
                  ),
                },
                {
                  key: 'source',
                  title: t('Nguồn'),
                  width: 140,
                  render: (guest) => <Text>{message(bookingSourceLabels[guest.source])}</Text>,
                },
              ]}
            />
          </div>
        )}
        <div data-console-toolbar="true" className={surface.footer}>
          <span>{filtering && guests.data?.items.length === 0 ? t('Không có khách phù hợp.') : null}</span>
          {filtering && (
            <Button
              intent="link"
              onPress={() => {
                setQ('');
                setSource('');
                setPage(0);
              }}
            >
              {t('Xóa bộ lọc')}
            </Button>
          )}
          <Pagination
            page={page}
            size={PAGE_SIZE}
            hasNext={!!guests.data?.hasNext}
            disabled={guests.isFetching}
            onPage={(next) => setPage(Math.max(0, next))}
          />
        </div>
      </section>
      {/* One overlay at a time: a stay opened from the profile returns to it on close. */}
      {guestId && !bookingId && (
        <GuestProfileDrawer
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          guestId={guestId}
          timeZone={timeZone}
          canReadBookings={can('booking.booking.read')}
          onOpenBooking={setBookingId}
          onClose={() => setGuestId(undefined)}
        />
      )}
      {bookingId && !editing && (
        <BookingDetailDrawer
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          bookingId={bookingId}
          onEdit={can('booking.booking.update') ? () => setEditing(true) : undefined}
          onOpenReservation={onOpenReservation}
          timeZone={timeZone}
          roomTypeName={(id) => types.data?.find((type) => type.id === id)?.name ?? id}
          onClose={() => setBookingId(undefined)}
        />
      )}
      {bookingId && editing && (
        <EditBookingDialog
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          bookingId={bookingId}
          timeZone={timeZone}
          can={can}
          managedStays={managedStays}
          onOpenReservation={onOpenReservation}
          onClose={() => setEditing(false)}
        />
      )}
    </YStack>
  );
}
