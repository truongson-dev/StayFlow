import { useState } from 'react';
import { Button, QrCode, Text, XStack, YStack } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import type { GenerateReservationQrDependencies } from '@repo/features/generate-reservation-qr';
import {
  formatStayClock,
  formatStayDay,
  roomTypeLabel,
  stayNightCount,
  translateUi,
  useNavigationState,
  type NavigationReporter,
} from '@/shared/lib';
import { GuestIdentityDialog } from '@/widgets/guest-identity';
import { StayOccupants } from '@/widgets/stay-occupants';
import { StayReceipt } from '@/widgets/arrival-success';
import { QueryFeedback } from '@/widgets/operation-feedback';
import type { StayDetailStatus } from '../model/stay-detail';
import { useStayDetail } from '../model/use-stay-detail';

const statusChips: Record<StayDetailStatus, { label: string; surface: string; text: string }> = {
  'in-house': { label: 'Đang ở', surface: '$operationsSuccessSurfaceThemed', text: '$operationsSuccessTextThemed' },
  'checked-out': {
    label: 'Đã trả phòng',
    surface: '$operationsInactiveSurfaceThemed',
    text: '$operationsTextMutedThemed',
  },
};

/** Date and time wrap only between each other, never inside a number. */
function StayMoment({
  label,
  value,
  timeZone,
  late,
}: {
  label: string;
  value: string;
  timeZone: string;
  late?: boolean;
}) {
  const color = late ? '$operationsDangerTextThemed' : '$color';
  return (
    <YStack gap={4} paddingVertical={14}>
      <Text fontSize={13} color="$operationsTextMutedThemed">
        {translateUi(label)}
      </Text>
      <XStack flexWrap="wrap" columnGap={6}>
        <Text fontSize={16} lineHeight={24} fontWeight="700" whiteSpace="nowrap" color={color}>
          {formatStayDay(value, timeZone)} ·
        </Text>
        <Text fontSize={16} lineHeight={24} fontWeight="700" whiteSpace="nowrap" color={color}>
          {formatStayClock(value, timeZone)}
        </Text>
      </XStack>
    </YStack>
  );
}

/**
 * The view-only stay detail: room, status, dates, admitted guests and the guest QR. Account,
 * extension, room move, service orders and checkout start live in Console.
 */
export function StayDetailPage({
  dependencies: d,
  reservationId,
  access,
  timeZone: hotelTimeZone,
  onNavigationState,
}: {
  dependencies: Omit<GenerateReservationQrDependencies, 'reservationId'>;
  reservationId: string;
  access: MyAccess;
  timeZone: string;
  onNavigationState: NavigationReporter;
}) {
  const [identityId, setIdentityId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrPending, setQrPending] = useState(false);
  const can = (permission: string) => hasPermission(access, permission);
  const canReadGuests = can('guest.identity.read');
  const stay = useStayDetail({ dependencies: d, reservationId });
  const value = stay.detail;
  useNavigationState(false, qrPending, onNavigationState);
  const timeZone = stay.timeZone ?? hotelTimeZone;
  const chip = value && statusChips[value.status];
  const card = {
    borderWidth: 1,
    borderColor: '$operationsBorderThemed',
    borderRadius: '$lg',
    backgroundColor: '$background',
    paddingHorizontal: 16,
  } as const;
  return (
    <YStack gap={20} flex={1} minHeight={0} minWidth={0} style={{ overflowY: 'auto' }}>
      <QueryFeedback pending={stay.pending} error={stay.error} loaded={!!value} onRetry={stay.refetch} />
      {value && chip && (
        <>
          <YStack gap={4}>
            <XStack gap={12} alignItems="center" flexWrap="wrap">
              <Text fontSize={26} lineHeight={34} fontWeight="800" flexShrink={1}>
                {translateUi('Phòng {0}', value.roomCode)}
              </Text>
              <YStack paddingHorizontal={10} paddingVertical={4} borderRadius={8} backgroundColor={chip.surface}>
                <Text fontSize={13} lineHeight={18} fontWeight="600" color={chip.text} whiteSpace="nowrap">
                  {translateUi(chip.label)}
                </Text>
              </YStack>
            </XStack>
            {value.roomTypeName && (
              <Text fontSize={16} color="$operationsTextMutedThemed">
                {roomTypeLabel(value.roomTypeName)}
              </Text>
            )}
            <Text selectable fontSize={13} letterSpacing={0.5} color="$operationsTextMutedThemed">
              {value.code}
            </Text>
          </YStack>
          <YStack className="stay-detail-dates" {...card}>
            <StayMoment label="Nhận phòng" value={value.checkIn} timeZone={timeZone} />
            <YStack height={1} backgroundColor="$operationsBorderThemed" />
            <StayMoment label="Trả phòng" value={value.checkOut} timeZone={timeZone} late={value.overdue} />
            <YStack height={1} backgroundColor="$operationsBorderThemed" />
            <Text fontSize={14} color="$operationsTextMutedThemed" paddingVertical={14}>
              {translateUi('{0} đêm', stayNightCount(value.checkIn, value.checkOut, timeZone))}
            </Text>
          </YStack>
          {canReadGuests && (
            <YStack gap={12}>
              <Text fontSize={18} lineHeight={26} fontWeight="700">
                {translateUi('Khách lưu trú ({0})', value.guests.length)}
              </Text>
              <YStack {...card}>
                {value.guests.length ? (
                  <StayOccupants
                    occupants={value.guests}
                    canReadNames
                    onViewDocuments={stay.error ? undefined : setIdentityId}
                  />
                ) : (
                  <Text muted paddingVertical={14}>
                    {translateUi('Chưa có khách được ghi nhận cho lưu trú này.')}
                  </Text>
                )}
              </YStack>
            </YStack>
          )}
          {value.status !== 'checked-out' && !stay.error && can('reservation.qr.generate') && (
            <YStack flexGrow={1} justifyContent="flex-end">
              <Button width="100%" onPress={() => setQrOpen(true)}>
                <QrCode size={20} color="$primaryForeground" />
                {translateUi('Hiển thị mã QR')}
              </Button>
            </YStack>
          )}
          {identityId && canReadGuests && !stay.error && (
            <GuestIdentityDialog
              key={`${d.sessionScope}:${d.accommodationId}:${identityId}`}
              dependencies={d}
              identityId={identityId}
              canEdit={can('guest.guest.update')}
              externalPms={stay.nativePms === false}
              timeZone={timeZone}
              onClose={() => setIdentityId(null)}
            />
          )}
          {qrOpen && !stay.error && (
            <ContentDialog
              title={translateUi('Mã QR dịch vụ')}
              closeLabel={translateUi('Đóng')}
              onClose={() => {
                if (!qrPending) setQrOpen(false);
              }}
              fixedHeader
            >
              <StayReceipt
                dependencies={d}
                timeZone={timeZone}
                onPendingChange={setQrPending}
                room={{
                  reservationId: value.id,
                  roomCode: value.roomCode,
                  roomTypeName: value.roomTypeName ? roomTypeLabel(value.roomTypeName) : undefined,
                  stayCode: value.code,
                  occupants: [],
                }}
                appearance="compact"
              />
            </ContentDialog>
          )}
        </>
      )}
    </YStack>
  );
}
