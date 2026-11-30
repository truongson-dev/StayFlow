import { Building2, User, Phone, Text, Button, StatusPill, ToastNotice, ClipboardPen } from '@di/ui';
import { DesktopOverlay, CardActionsMenu } from '@di/ui/desktop.web';
import { RecordSection, RecordFields, RecordToolbar } from '@di/ui/record-detail.web';
import type { Accommodation } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';
import { formatPhone } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { accommodationModelLabel, formatDate, timeZoneLabel } from '@/shared/lib';
import { ownerName } from '../lib/owner-contact';
import { AgencyClientAssignments } from '@/widgets/agency-client-assignments';
import { OwnerAccountStatus } from './owner-account-status';

export function ClientDetailDrawer({
  hotel,
  agencyName,
  readOnly,
  client,
  sessionScope,
  getScope,
  saved,
  onClose,
  onEdit,
  onAvailability,
  onResetPassword,
  resetting,
}: {
  hotel: Accommodation;
  agencyName: string;
  readOnly: boolean;
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  saved: boolean;
  onClose(): void;
  onEdit?: () => void;
  onAvailability?: () => void;
  onResetPassword?: () => void;
  resetting: boolean;
}) {
  const { t, intl } = useConsoleText();
  const phone = (value?: string | null) =>
    value ? <a href={`tel:${encodeURIComponent(value)}`}>{formatPhone(value)}</a> : '—';
  const email = (value?: string | null) => (value ? <a href={`mailto:${encodeURIComponent(value)}`}>{value}</a> : '—');
  return (
    <DesktopOverlay
      size="record"
      title={hotel.name}
      label={t('Chi tiết khách sạn')}
      eyebrow={t('Chi tiết khách sạn')}
      showClose
      onClose={onClose}
      contentGap={0}
      headerContent={
        <RecordToolbar
          compact
          meta={
            <>
              <Text muted fontSize={13}>
                {hotel.code}
              </Text>
              <StatusPill tone={hotel.status === 'active' ? 'success' : 'neutral'}>
                {t(hotel.status === 'active' ? 'Đang hoạt động' : 'Tạm ngưng')}
              </StatusPill>
            </>
          }
        />
      }
      footer={
        <>
          {onResetPassword && (
            <Button disabled={resetting} onPress={onResetPassword}>
              {t(resetting ? 'Đang gửi…' : 'Reset mật khẩu')}
            </Button>
          )}
          {onEdit && (
            <Button onPress={onEdit}>
              <ClipboardPen size={16} color="$primaryForeground" />
              {t('Sửa')}
            </Button>
          )}
          {onAvailability && (
            <CardActionsMenu
              label={t('Thao tác cho {0}', hotel.name)}
              options={[
                {
                  label: t(hotel.status === 'active' ? 'Tạm ngưng khách sạn' : 'Mở lại khách sạn'),
                  destructive: hotel.status === 'active',
                  onSelect: onAvailability,
                },
              ]}
            />
          )}
        </>
      }
    >
      {saved && <ToastNotice tone="success">{t('Đã lưu thay đổi.')}</ToastNotice>}
      <RecordSection
        title={t('Thông tin khách sạn')}
        icon={<Building2 size={18} color="$actionTextThemed" />}
        divider={false}
      >
        <RecordFields
          items={[
            { label: t('Mô hình'), value: t(accommodationModelLabel(hotel.type)) },
            { label: t('Múi giờ'), value: timeZoneLabel(hotel.timeZone) },
            { label: t('Địa chỉ'), value: hotel.address || '—', wide: true },
            ...(readOnly ? [{ label: t('Đối tác phụ trách'), value: agencyName, wide: true }] : []),
          ]}
        />
      </RecordSection>
      <RecordSection title={t('Liên hệ')} icon={<Phone size={18} color="$actionTextThemed" />}>
        <RecordFields
          items={[
            { label: t('Hotline'), value: phone(hotel.hotline) },
            { label: t('Email'), value: email(hotel.email), wide: true },
          ]}
        />
      </RecordSection>
      <RecordSection title={t('Chủ khách sạn')} icon={<User size={18} color="$actionTextThemed" />}>
        <RecordFields
          items={[
            { label: t('Họ và tên'), value: ownerName(hotel) },
            { label: t('Số điện thoại'), value: phone(hotel.owner?.phone) },
            { label: t('Email'), value: email(hotel.owner?.email), wide: true },
          ]}
        />
        {readOnly && (
          <OwnerAccountStatus
            key={hotel.ownerId}
            client={client}
            sessionScope={sessionScope}
            getScope={getScope}
            ownerId={hotel.ownerId}
          />
        )}
      </RecordSection>
      {!readOnly && (
        <AgencyClientAssignments
          client={client}
          sessionScope={sessionScope}
          getScope={getScope}
          kind="ACCOMMODATION"
          targetId={hotel.id}
        />
      )}
      <Text muted fontSize={12}>
        {t('Cập nhật')}: {formatDate(hotel.updatedAt, intl)}
      </Text>
    </DesktopOverlay>
  );
}
