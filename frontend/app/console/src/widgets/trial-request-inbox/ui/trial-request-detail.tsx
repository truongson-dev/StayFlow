import type { ReactNode } from 'react';
import { Text, StatusPill, Phone, ClipboardPen, User, Clock } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { RecordFields, RecordSection, RecordToolbar } from '@di/ui/record-detail.web';
import type { TrialRequest } from '@repo/entities/trial-request';
import { formatPhone } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { trialRequestStatusLabels, trialRequestCancelReasonLabels } from '../model/presentation';
export function TrialRequestDetail({
  request: r,
  onClose,
  actions,
  context,
}: {
  request: TrialRequest;
  onClose(): void;
  actions?: ReactNode;
  context?: ReactNode;
}) {
  const { t, intl } = useConsoleText();
  return (
    <DesktopOverlay
      mode="drawer"
      size="record"
      title={r.fullName}
      eyebrow={t('Đăng ký dùng thử')}
      onClose={onClose}
      showClose
      contentGap={0}
      footer={r.status === 'OPEN' || r.status === 'CLAIMED' ? actions : undefined}
      headerContent={
        <RecordToolbar
          compact
          meta={
            <>
              <Text muted fontSize={13}>
                {r.code}
              </Text>
              <StatusPill
                tone={
                  r.status === 'COMPLETED'
                    ? 'success'
                    : r.status === 'CANCELLED'
                      ? 'neutral'
                      : r.status === 'CLAIMED'
                        ? 'warning'
                        : 'info'
                }
              >
                {t(trialRequestStatusLabels[r.status])}
              </StatusPill>
            </>
          }
        />
      }
    >
      <RecordSection title={t('Liên hệ')} icon={<Phone size={18} color="$actionTextThemed" />} divider={false}>
        <RecordFields
          items={[
            {
              label: t('Số điện thoại'),
              value: r.phone ? <a href={`tel:${encodeURIComponent(r.phone)}`}>{formatPhone(r.phone)}</a> : t('Đã ẩn'),
            },
            {
              label: t('Email'),
              wide: true,
              value: r.email ? <a href={`mailto:${encodeURIComponent(r.email)}`}>{r.email}</a> : t('Đã ẩn'),
            },
          ]}
        />
      </RecordSection>
      <RecordSection title={t('Nhu cầu')} icon={<ClipboardPen size={18} color="$actionTextThemed" />}>
        <Text fontSize={14} lineHeight={22}>
          {r.need}
        </Text>
        {r.note && <RecordFields items={[{ label: t('Ghi chú'), value: r.note, wide: true }]} />}
      </RecordSection>
      {r.claimedByAgencyName && (
        <RecordSection title={t('Đối tác nhận')} icon={<User size={18} color="$actionTextThemed" />}>
          <Text fontSize={14}>{r.claimedByAgencyName}</Text>
        </RecordSection>
      )}
      {context}
      <RecordSection title={t('Tiến trình')} icon={<Clock size={18} color="$actionTextThemed" />}>
        <RecordFields
          items={[
            { label: t('Gửi lúc'), value: formatDateTime(r.createdAt, intl) },
            ...(r.claimedAt ? [{ label: t('Đã nhận'), value: formatDateTime(r.claimedAt, intl) }] : []),
            ...(r.status === 'COMPLETED' || r.status === 'CANCELLED'
              ? [{ label: t(trialRequestStatusLabels[r.status]), value: formatDateTime(r.updatedAt, intl) }]
              : []),
            ...(r.cancelReason
              ? [{ label: t('Lý do hủy'), value: t(trialRequestCancelReasonLabels[r.cancelReason]), wide: true }]
              : []),
            ...(r.cancelNote ? [{ label: t('Mô tả'), value: r.cancelNote, wide: true }] : []),
          ]}
        />
      </RecordSection>
    </DesktopOverlay>
  );
}
