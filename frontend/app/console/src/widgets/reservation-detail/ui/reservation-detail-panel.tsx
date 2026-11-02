import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bed, Clipboard, ConciergeBell, LogOut, Button, LoadFailedState, Tabs, Text, ToastNotice, X } from '@di/ui';
import { managedReservationQueryOptions, type ManagedReservation } from '@repo/entities/reservation';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { requestError, useHotelToday } from '@/shared/lib';
import { GuestIdentityDialog } from './guest-identity-dialog';
import { ReservationStayTab } from './reservation-stay-tab';
import styles from './reservation-detail.module.css';

export type ReservationDetailTab = 'stay' | 'account' | 'services';

/** Reservation owns the actual stay. App/page supplies sibling blocks and navigation through slots. */
export function ReservationDetailPanel({
  client,
  sessionScope,
  accommodationId,
  reservationId,
  timeZone,
  timeZoneKnown = true,
  nativePms = false,
  can,
  tab,
  onTabChange,
  onClose,
  onAction,
  onOpenBooking,
  account,
  services,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  reservationId: string;
  timeZone: string;
  timeZoneKnown?: boolean;
  nativePms?: boolean;
  can: (permission: string) => boolean;
  tab: ReservationDetailTab;
  onTabChange: (tab: ReservationDetailTab) => void;
  onClose: () => void;
  onAction: (action: 'move' | 'extend' | 'checkout', id: string) => void;
  onOpenBooking?: (id: string) => void;
  account: (stay: ManagedReservation) => ReactNode;
  services: (stay: ManagedReservation) => ReactNode;
}) {
  const [identityId, setIdentityId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { t, message } = useConsoleText();
  const today = useHotelToday(timeZone);
  const readable = can('reservation.reservation.read');
  const stay = useQuery({
    ...managedReservationQueryOptions(client, sessionScope, accommodationId, reservationId),
    enabled: readable,
  });
  const data = readable && !stay.isError ? stay.data : undefined;
  const nativeWritable = data?.nativePms ?? nativePms;
  const active = data?.status === 'IN_HOUSE';
  const canCheckout = nativeWritable && active && can('booking.stay.check_out');
  const shownTab = tab === 'account' && !can('billing.folio.read') ? 'stay' : tab;
  const tabs = [
    {
      value: 'stay' as const,
      label: t('Lưu trú'),
      icon: <Bed size={18} color={shownTab === 'stay' ? '$primary' : '$muted'} />,
    },
    ...(can('billing.folio.read')
      ? [
          {
            value: 'account' as const,
            label: t('Chi phí'),
            icon: <Clipboard size={18} color={shownTab === 'account' ? '$primary' : '$muted'} />,
          },
        ]
      : []),
    {
      value: 'services' as const,
      label: t('Dịch vụ'),
      icon: <ConciergeBell size={18} color={shownTab === 'services' ? '$primary' : '$muted'} />,
    },
  ];
  const close = (
    <Button intent="ghost" iconOnly aria-label={t('Đóng chi tiết lưu trú')} onPress={onClose}>
      <X size={18} />
    </Button>
  );
  return (
    <section className={styles.panel} aria-label={t('Chi tiết lưu trú')}>
      <header className={styles.header}>
        <div>
          <h2 className={styles.heading}>{data ? t('Phòng {0}', data.roomCode) : t('Chi tiết lưu trú')}</h2>
          <div className={styles.subtitle}>{data?.code ?? t('Đang tải…')}</div>
        </div>
        {close}
      </header>
      <div className={styles.tabs}>
        <Tabs compact items={tabs} value={shownTab} onChange={(value) => onTabChange(value as ReservationDetailTab)} />
      </div>
      <div className={styles.body}>
        {stay.isError && (
          <>
            <ToastNotice eventKey={stay.error} action={{ label: t('Thử lại'), onPress: () => void stay.refetch() }}>
              {message(requestError(stay.error))}
            </ToastNotice>
            {!data && <LoadFailedState message={t('Chưa tải được lưu trú.')} onRetry={() => void stay.refetch()} />}
          </>
        )}
        {stay.isPending && <Text color="$muted">{t('Đang tải lưu trú…')}</Text>}
        {data && shownTab !== 'services' && (
          <ReservationStayTab
            stay={data}
            today={today}
            timeZone={timeZone}
            timeZoneKnown={timeZoneKnown}
            nativeWritable={nativeWritable}
            can={can}
            onAction={onAction}
            onOpenBooking={onOpenBooking}
            onViewIdentity={setIdentityId}
          />
        )}
        {data && shownTab === 'account' && account(data)}
        {data && shownTab === 'services' && services(data)}
      </div>
      {data && canCheckout && (
        <footer className={styles.footer}>
          <Button onPress={() => onAction('checkout', data.id)}>
            <LogOut size={18} color="$primaryForeground" />
            {t('Trả phòng')}
          </Button>
        </footer>
      )}
      {data && identityId && can('guest.identity.read') && (
        <GuestIdentityDialog
          key={`${sessionScope}:${accommodationId}:${identityId}`}
          dependencies={{ client, queryClient, sessionScope, accommodationId }}
          identityId={identityId}
          canEdit={can('guest.guest.update')}
          externalPms={!nativeWritable}
          timeZone={timeZone}
          onClose={() => setIdentityId(null)}
        />
      )}
    </section>
  );
}
