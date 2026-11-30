import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Calendar,
  CompactChatAvatar,
  Printer,
  QrImage,
  StayQrPaper,
  SuccessMark,
  Text,
  Theme,
  ToastNotice,
  XStack,
  YStack,
} from '@di/ui';
import { useReducedMotion } from '@di/ui/desktop.web';
import type { CheckInResult } from '@repo/entities/booking';
import { accommodationQueryOptions } from '@repo/entities/property';
import type { CheckInStayDependencies } from '@repo/features/check-in-stay';
import { generateReservationQrMutationOptions } from '@repo/features/generate-reservation-qr';
import { formatZonedDate, zonedTime } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { printDocument } from '@/shared/platform';

type BookedRoom = CheckInResult['booking']['rooms'][number];

const cardProps = { borderWidth: 1, borderColor: '$borderColor', borderRadius: '$lg', minWidth: 0 } as const;

/**
 * What the receptionist hands over once a room is received: the room, who stays in it and its service QR. The
 * credential lives on this screen only. Without a usable one a fresh QR is asked for, never failing the check-in.
 */
export function CheckInSuccess({
  dependencies: d,
  result,
  room,
  roomTypeName,
  timeZone,
  canReadHotel,
}: {
  dependencies: CheckInStayDependencies;
  result: CheckInResult;
  room: BookedRoom | undefined;
  roomTypeName: string | undefined;
  timeZone: string;
  canReadHotel: boolean;
}) {
  const { t, intl } = useConsoleText();
  const reduced = useReducedMotion();
  const issued = result.guestCredential;
  const hotel = useQuery({
    ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: canReadHotel,
  });
  const qr = useMutation(generateReservationQrMutationOptions({ ...d, reservationId: issued.reservationId }));
  const { mutate } = qr;
  const asked = useRef(false);
  useEffect(() => {
    if (!issued.guestUrl && !asked.current) {
      asked.current = true;
      mutate();
    }
  }, [issued.guestUrl, mutate]);
  const credential = issued.guestUrl ? issued : qr.data;

  const [printing, setPrinting] = useState(false);
  const [printFailed, setPrintFailed] = useState(false);
  const paper = useRef<HTMLDivElement>(null);
  const print = async () => {
    setPrinting(true);
    setPrintFailed(false);
    setPrintFailed(!(await printDocument(paper.current, t('In mã QR'), { width: 105, height: 148 })));
    setPrinting(false);
  };

  const top = useRef<ComponentRef<typeof YStack>>(null);
  useLayoutEffect(() => {
    if (top.current instanceof HTMLElement) top.current.scrollIntoView({ block: 'start' });
  }, []);

  const code = room?.roomCode ?? '';
  const occupants = room?.occupants ?? [];
  const guest = occupants.find((person) => person.isPrimary)?.fullName ?? occupants[0]?.fullName;
  const stamp = (instant: string) => `${formatZonedDate(instant, intl, timeZone)} · ${zonedTime(instant, timeZone)}`;
  const dates = [
    { label: t('Nhận phòng'), value: room?.checkedInAt },
    { label: t('Dự kiến trả'), value: result.booking.checkOut },
  ];
  return (
    <YStack ref={top} gap={20} minWidth={0}>
      <YStack alignItems="center" gap={8}>
        <YStack
          transition={reduced ? null : 'medium'}
          animateOnly={['opacity', 'transform']}
          enterStyle={reduced ? undefined : { opacity: 0, scale: 0.6 }}
        >
          <SuccessMark />
        </YStack>
        <Text role="status" fontSize={24} lineHeight={32} fontWeight="700" textAlign="center">
          {t('Đã giao phòng {0}', code)}
        </Text>
        {guest && (
          <Text muted textAlign="center">
            {t('{0} đã nhận phòng', guest)}
          </Text>
        )}
      </YStack>
      <YStack {...cardProps} padding="$md" gap="$xs">
        <XStack gap="$sm" alignItems="center" flexWrap="wrap">
          <Text fontSize={20} lineHeight={28} fontWeight="700" flexShrink={1}>
            {t('Phòng {0}', code)}
          </Text>
          <Badge backgroundColor="$operationsSuccessSurfaceThemed" color="$primary">
            {t('Đang có khách')}
          </Badge>
        </XStack>
        {roomTypeName && <Text muted>{roomTypeName}</Text>}
        {dates.map(
          ({ label, value }) =>
            value && (
              <XStack
                key={label}
                gap="$sm"
                alignItems="center"
                flexWrap="wrap"
                paddingVertical="$sm"
                borderTopWidth={1}
                borderColor="$borderColor"
              >
                <Calendar size={18} color="$primary" aria-hidden />
                <Text muted flex={1}>
                  {label}
                </Text>
                <Text fontWeight="600">{stamp(value)}</Text>
              </XStack>
            ),
        )}
      </YStack>
      <YStack gap="$sm" minWidth={0}>
        <XStack gap="$sm" alignItems="center">
          <Text fontSize={16} fontWeight="700">
            {t('Khách lưu trú')}
          </Text>
          <Badge>{occupants.length}</Badge>
        </XStack>
        <YStack {...cardProps}>
          {occupants.map((person, index) => (
            <XStack
              key={person.id}
              gap="$sm"
              alignItems="center"
              padding="$sm"
              borderTopWidth={index > 0 ? 1 : 0}
              borderColor="$borderColor"
            >
              <CompactChatAvatar name={person.fullName ?? ''} size={36} />
              <YStack flex={1} minWidth={0}>
                <Text fontWeight="600">{person.fullName || t('Khách lưu trú')}</Text>
                <Text muted fontSize={12}>
                  {t(person.isPrimary ? 'Đại diện' : 'Đi cùng')}
                </Text>
              </YStack>
            </XStack>
          ))}
        </YStack>
      </YStack>
      {credential ? (
        <YStack gap="$sm" alignItems="center" minWidth={0}>
          <Text alignSelf="flex-start" fontSize={16} fontWeight="700">
            {t('QR dịch vụ phòng')}
          </Text>
          <QrImage value={credential.guestUrl} size={180} label={t('Mã QR truy cập dịch vụ lưu trú')} />
          <YStack gap="$xs" alignItems="center">
            <Text muted fontSize={13} textAlign="center">
              {t('Mời khách quét để sử dụng dịch vụ')}
            </Text>
            <Text muted fontSize={12} textAlign="center">
              {t('Hiệu lực đến {0}', formatDateTime(credential.expiresAt, intl, timeZone))}
            </Text>
          </YStack>
          <Button
            intent="outline"
            width="100%"
            disabled={printing || (canReadHotel && !hotel.data)}
            onPress={() => void print()}
          >
            <Printer size={20} color="$primary" />
            {t('In mã QR')}
          </Button>
          {canReadHotel && hotel.isError && !hotel.data && (
            <Button intent="ghost" onPress={() => void hotel.refetch()}>
              {t('Thử lại')}
            </Button>
          )}
          {printFailed && <ToastNotice tone="error">{t('Không mở được cửa sổ in. Vui lòng thử lại.')}</ToastNotice>}
          <div aria-hidden="true" style={{ height: 0, overflow: 'hidden', width: '100%' }}>
            <div ref={paper} style={{ width: 397 }}>
              <Theme name="light">
                <StayQrPaper
                  hotelName={hotel.data?.name}
                  greeting={t('Chào mừng quý khách')}
                  room={t('PHÒNG {0}', code)}
                  roomType={roomTypeName}
                  heading={t('Dịch vụ trong tầm tay')}
                  qr={<QrImage value={credential.guestUrl} size={200} label={t('Mã QR truy cập dịch vụ lưu trú')} />}
                  instructions={{
                    title: t('Quét mã bằng camera điện thoại'),
                    detail: t('để sử dụng dịch vụ trong thời gian lưu trú.'),
                  }}
                  expiry={{
                    label: t('Hiệu lực đến'),
                    value: formatDateTime(credential.expiresAt, intl, timeZone),
                  }}
                  note={t('Mã dành riêng cho khách phòng {0}.', code)}
                />
              </Theme>
            </div>
          </div>
        </YStack>
      ) : qr.isError ? (
        <YStack gap="$sm">
          <Text muted textAlign="center">
            {t('Phòng đã nhận khách. Chưa tải được QR, vui lòng thử lại.')}
          </Text>
          <Button intent="outline" onPress={() => mutate()}>
            {t('Tải lại QR')}
          </Button>
        </YStack>
      ) : (
        <Text role="status" muted textAlign="center">
          {t('Đang tải QR…')}
        </Text>
      )}
    </YStack>
  );
}
