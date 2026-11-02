import { Bed, Button, CalendarClock, ChevronRight, Clipboard, RefreshCw, StatusPill, User } from '@di/ui';
import { RecordSection } from '@di/ui/record-detail.web';
import {
  managedOccupantLabel,
  managedReservationTiming,
  managedReservationTimingLabels,
  type ManagedReservation,
} from '@repo/entities/reservation';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDate, formatDateTime, ratePlanLabel } from '@/shared/lib';
import styles from './reservation-stay-tab.module.css';

/**
 * The Lưu trú tab of the stay panel. Every block shares one left and right edge; each action sits on the line of what
 * it acts on (the stay's extension on its status row, the room move on the room section, a person's identity on that
 * person). Long names wrap inside their own column, so no action leaves its row.
 */
export function ReservationStayTab({
  stay,
  today,
  timeZone,
  timeZoneKnown,
  nativeWritable,
  can,
  onAction,
  onOpenBooking,
  onViewIdentity,
}: {
  stay: ManagedReservation;
  today: string;
  timeZone: string;
  timeZoneKnown: boolean;
  nativeWritable: boolean;
  can: (permission: string) => boolean;
  onAction: (action: 'move' | 'extend', id: string) => void;
  onOpenBooking?: (id: string) => void;
  onViewIdentity: (identityId: string) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const active = stay.status === 'IN_HOUSE';
  const editable = nativeWritable && active && can('reservation.reservation.update');
  const canViewIdentity = can('guest.identity.read');
  const occupantName = (person: ManagedReservation['occupants'][number], index: number) => {
    const label = managedOccupantLabel(person, canViewIdentity, { key: 'Khách lưu trú {0}', values: [index + 1] });
    return label.name ?? message(label.missing);
  };
  const timing = managedReservationTiming(stay, { today, timeZone });
  const clock = (iso: string) =>
    new Intl.DateTimeFormat(intl, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(
      new Date(iso),
    );
  const rows = [
    { label: t('Hạng phòng'), value: stay.roomTypeName },
    // An external PMS prices its stays: StayFlow has no rate plan for them (T11).
    ...(stay.ratePlan ? [{ label: t('Gói giá'), value: ratePlanLabel(stay.ratePlan, t) }] : []),
    ...(stay.checkedOutAt
      ? [{ label: t('Đã trả phòng lúc'), value: formatDateTime(stay.checkedOutAt, intl, timeZone) }]
      : []),
    ...(stay.price && can('billing.folio.read')
      ? [{ label: t('Tiền phòng'), value: formatMoney(stay.price.roomTotal, intl), figure: true }]
      : []),
  ];
  return (
    <div className={styles.stay}>
      <div className={styles.statusRow}>
        <StatusPill compact tone={active ? 'success' : 'neutral'}>
          {t(active ? 'Đang ở' : 'Đã trả phòng')}
        </StatusPill>
        {(timing.kind === 'overdue' || (timeZoneKnown && timing.kind === 'due-out')) && (
          <StatusPill tone={timing.kind === 'overdue' ? 'danger' : 'warning'}>
            {message(managedReservationTimingLabels[timing.kind])}
          </StatusPill>
        )}
        {!timeZoneKnown && <StatusPill tone="neutral">{t('Giờ UTC')}</StatusPill>}
        {editable && timeZoneKnown && (
          <span className={styles.edgeAction}>
            <Button intent="ghost" compactAction onPress={() => onAction('extend', stay.id)}>
              <CalendarClock size={18} color="$actionTextThemed" />
              {t('Gia hạn')}
            </Button>
          </span>
        )}
      </div>
      <div className={styles.dates}>
        <div className={styles.date}>
          <span className={styles.dateLabel}>{t('Nhận phòng')}</span>
          <time className={styles.dateValue} dateTime={stay.checkIn}>
            {formatDate(stay.checkIn, intl, timeZone)}
          </time>
          <span>{clock(stay.checkIn)}</span>
        </div>
        <div className={styles.date}>
          <span className={styles.dateLabel}>{t('Trả phòng dự kiến')}</span>
          <time className={styles.dateValue} dateTime={stay.checkOut}>
            {formatDate(stay.checkOut, intl, timeZone)}
          </time>
          <span>{clock(stay.checkOut)}</span>
        </div>
      </div>
      <RecordSection
        title={t('Phòng lưu trú')}
        icon={<Bed size={18} />}
        aside={
          editable && can('booking.stay.check_in') ? (
            <span className={styles.edgeAction}>
              <Button intent="ghost" compactAction onPress={() => onAction('move', stay.id)}>
                <RefreshCw size={18} color="$actionTextThemed" />
                {t('Đổi phòng')}
              </Button>
            </span>
          ) : undefined
        }
      >
        <dl className={styles.rows}>
          {rows.map((row) => (
            <div key={row.label} className={styles.row}>
              <dt className={styles.label}>{row.label}</dt>
              <dd className={row.figure ? styles.figure : styles.value}>{row.value}</dd>
            </div>
          ))}
        </dl>
      </RecordSection>
      <RecordSection title={t('Người lưu trú')} icon={<User size={18} />}>
        {stay.occupants.length ? (
          <ul className={styles.rows}>
            {stay.occupants.map((person, index) => (
              <li key={person.identityId} className={styles.occupant}>
                <div className={styles.who}>
                  <span className={styles.label}>
                    {person.isPrimary ? t('Khách đại diện') : t('Khách lưu trú {0}', index + 1)}
                  </span>
                  <span className={styles.name}>{occupantName(person, index)}</span>
                </div>
                {canViewIdentity && (
                  <span className={styles.edgeAction}>
                    <Button intent="ghost" compactAction onPress={() => onViewIdentity(person.identityId)}>
                      <Clipboard size={18} color="$actionTextThemed" />
                      {t('Xem giấy tờ')}
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <span className={styles.empty}>{t('Chưa có thông tin người lưu trú.')}</span>
        )}
      </RecordSection>
      {stay.bookingId && onOpenBooking && (
        <div className={styles.bookingRow}>
          <div className={styles.edgeRow}>
            <Button
              intent="ghost"
              width="100%"
              justifyContent="flex-start"
              onPress={() => onOpenBooking(stay.bookingId!)}
            >
              <Clipboard size={18} color="$actionTextThemed" />
              {t('Xem đặt phòng gốc')}
              <span className={styles.chevron}>
                <ChevronRight size={16} color="$actionTextThemed" />
              </span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
