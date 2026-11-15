import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { accommodationQueryOptions } from '@repo/entities/property';
import { printElement } from '@/shared/platform';
import { ReservationReceipt } from './reservation-receipt';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Calendar,
  CompactChatAvatar,
  Printer,
  QrImage,
  SuccessMark,
  Text,
  ToastNotice,
  XStack,
  YStack,
} from '@di/ui';
import {
  generateReservationQrMutationOptions,
  type GenerateReservationQrDependencies,
} from '@repo/features/generate-reservation-qr';
import { formatStayClock, formatStayDay, formatStayTime, translateUi, useUiLanguage } from '@/shared/lib';
import { type ReservationQr } from '@repo/entities/reservation';

type Dependencies = Omit<GenerateReservationQrDependencies, 'reservationId'>;
interface Room {
  reservationId: string | null;
  roomCode: string | null;
  roomTypeName?: string;
  startsAt?: string | null;
  expiresAt?: string;
  stayCode?: string;
  occupants: { id: string; fullName?: string | null; isPrimary: boolean }[];
}

/**
 * One room's fresh Guest QR, generated on mount; also shown after an in-house stay is extended (B14).
 * `compact` shows only the room line, the QR and its validity for a dialog opened from the stay detail.
 */
export function StayReceipt({
  dependencies,
  room,
  timeZone,
  credential: initial,
  autoGenerate = true,
  onPendingChange,
  onPrint,
  appearance = 'card',
}: {
  dependencies: Dependencies;
  room: Room;
  timeZone: string;
  credential?: ReservationQr;
  autoGenerate?: boolean;
  onPendingChange?: (pending: boolean) => void;
  /** "In mã QR" was pressed. */
  onPrint?: () => void;
  appearance?: 'card' | 'plain' | 'compact';
}) {
  const compact = appearance === 'compact';
  const language = useUiLanguage();
  const [printing, setPrinting] = useState(false);
  const [printFailed, setPrintFailed] = useState(false);
  const printLock = useRef(false);
  const paper = useRef<HTMLDivElement>(null);
  const hotel = useQuery({
    ...accommodationQueryOptions(dependencies.client, dependencies.sessionScope, dependencies.accommodationId),
    enabled: false,
  });
  async function printQr() {
    if (!paper.current || printLock.current) return;
    onPrint?.();
    printLock.current = true;
    setPrinting(true);
    setPrintFailed(false);
    try {
      await printElement(paper.current, translateUi('In mã QR'), { width: 105, height: 148 });
    } catch {
      setPrintFailed(true);
    } finally {
      printLock.current = false;
      setPrinting(false);
    }
  }
  const qr = useMutation(generateReservationQrMutationOptions({ ...dependencies, reservationId: room.reservationId! }));
  useEffect(() => {
    onPendingChange?.(qr.isPending || printing);
    return () => onPendingChange?.(false);
  }, [qr.isPending, printing, onPendingChange]);
  const started = useRef(false);
  const { mutate } = qr;
  useEffect(() => {
    if (autoGenerate && !initial && !started.current) {
      started.current = true;
      mutate();
    }
  }, [autoGenerate, initial, mutate]);
  const credential = initial ?? qr.data;
  return (
    <YStack
      width="100%"
      minWidth={0}
      gap="$md"
      padding={appearance === 'card' ? '$md' : 0}
      borderRadius="$lg"
      borderWidth={appearance === 'card' ? 1 : 0}
      borderColor="$borderColor"
      backgroundColor="$background"
      alignItems="center"
    >
      {compact ? (
        <Text muted textAlign="center" width="100%" numberOfLines={1}>
          {[translateUi('Phòng {0}', room.roomCode ?? ''), room.roomTypeName].filter(Boolean).join(' · ')}
        </Text>
      ) : (
        <YStack gap="$xs" width="100%">
          <XStack gap="$sm" alignItems="center" flexWrap="wrap">
            <Text fontSize={22} fontWeight="700" flexShrink={1}>
              {translateUi('Phòng {0}', room.roomCode ?? '')}
            </Text>
            <Badge backgroundColor="$operationsSuccessSurfaceThemed" color="$primary">
              {translateUi('Đang có khách')}
            </Badge>
          </XStack>
          {room.roomTypeName && <Text muted>{room.roomTypeName}</Text>}
        </YStack>
      )}
      {!compact && (room.startsAt || room.expiresAt) && (
        <YStack width="100%">
          {[
            { label: 'Nhận phòng', value: room.startsAt },
            { label: 'Dự kiến trả', value: room.expiresAt },
          ].map(
            ({ label, value }) =>
              value && (
                <XStack
                  key={label}
                  gap="$sm"
                  alignItems="center"
                  flexWrap="wrap"
                  paddingVertical="$sm"
                  borderBottomWidth={1}
                  borderColor="$borderColor"
                >
                  <Calendar size={18} color="$primary" />
                  <Text muted flex={1}>
                    {translateUi(label)}
                  </Text>
                  <Text fontWeight="600">
                    {formatStayDay(value, timeZone)} · {formatStayClock(value, timeZone)}
                  </Text>
                </XStack>
              ),
          )}
        </YStack>
      )}
      {!compact && (
        <YStack gap="$sm" width="100%" paddingBottom="$md" borderBottomWidth={1} borderColor="$borderColor">
          <XStack gap="$sm" alignItems="center">
            <Text fontSize={16} fontWeight="700">
              {translateUi('Khách lưu trú')}
            </Text>
            <Badge>{room.occupants.length}</Badge>
          </XStack>
          {room.occupants.map((person) => (
            <XStack key={person.id} gap="$sm" alignItems="center">
              <CompactChatAvatar name={person.fullName ?? ''} size={36} />
              <YStack flex={1} minWidth={0}>
                <Text fontWeight="600">{person.fullName || translateUi('Khách lưu trú')}</Text>
                <Text muted fontSize={12}>
                  {translateUi(person.isPrimary ? 'Đại diện' : 'Đi cùng')}
                </Text>
              </YStack>
            </XStack>
          ))}
        </YStack>
      )}
      {credential ? (
        <>
          {!compact && (
            <Text alignSelf="flex-start" fontSize={16} fontWeight="700">
              {translateUi('QR dịch vụ phòng')}
            </Text>
          )}
          <QrImage
            value={credential.guestUrl}
            size={compact ? 220 : 180}
            label={translateUi('Mã QR truy cập dịch vụ lưu trú')}
          />
          <YStack gap="$xs" alignItems="center">
            {!compact && (
              <Text muted fontSize={13} textAlign="center">
                {translateUi('Mời khách quét để sử dụng dịch vụ')}
              </Text>
            )}
            <Text muted fontSize={12} textAlign="center">
              {translateUi('Hiệu lực đến {0}', formatStayTime(credential.expiresAt, timeZone))}
            </Text>
          </YStack>
          <ContentDialogActions>
            <Button
              intent="outline"
              width="100%"
              disabled={printing || hotel.isPending || !hotel.data}
              onPress={() => void printQr()}
            >
              <Printer size={20} color="$primary" />
              {translateUi('In mã QR')}
            </Button>
          </ContentDialogActions>
          {hotel.data && (
            <div aria-hidden="true" style={{ height: 0, overflow: 'hidden', width: '100%' }}>
              <div ref={paper} style={{ width: 397 }}>
                <ReservationReceipt
                  credential={credential}
                  hotelName={hotel.data.name}
                  roomLabel={room.roomCode ?? ''}
                  timeZone={timeZone}
                  roomTypeName={room.roomTypeName}
                  stayCode={room.stayCode}
                  content={{
                    template: 'bill',
                    expiry: true,
                    instructions: true,
                    greeting: 'Chào mừng quý khách',
                    message: '',
                    language,
                  }}
                />
              </div>
            </div>
          )}
          {hotel.isError && !hotel.data && (
            <Button intent="ghost" onPress={() => void hotel.refetch()}>
              {translateUi('Thử lại')}
            </Button>
          )}
          {printFailed && (
            <ToastNotice tone="error">{translateUi('Không mở được cửa sổ in. Vui lòng thử lại.')}</ToastNotice>
          )}
        </>
      ) : !autoGenerate ? (
        <Text muted>{translateUi('Nhận phòng thành công')}</Text>
      ) : qr.isError ? (
        <YStack gap="$sm" width="100%">
          <Text muted textAlign="center">
            {translateUi('Phòng đã nhận khách. Chưa tải được QR, vui lòng thử lại.')}
          </Text>
          <Button intent="outline" onPress={() => mutate()}>
            {translateUi('Tải lại QR')}
          </Button>
        </YStack>
      ) : (
        <Text role="status" muted>
          {translateUi('Đang tải QR…')}
        </Text>
      )}
    </YStack>
  );
}

/** Both reception paths end here. Credentials stay in this screen's ephemeral mutation state. */
export function ArrivalSuccess({
  dependencies,
  bookingCode,
  rooms,
  credential,
  timeZone,
  busy,
  headingInShell = false,
  onDone,
  referenceLabel,
  doneLabel,
  autoGenerateQr = true,
  onIssued,
}: {
  dependencies: Dependencies;
  bookingCode: string;
  rooms: Room[];
  credential?: ReservationQr;
  timeZone: string;
  busy: boolean;
  headingInShell?: boolean;
  onDone: () => void;
  referenceLabel?: string;
  doneLabel?: string;
  autoGenerateQr?: boolean;
  /** The access QR was handed over: its "In mã QR" was pressed, or the desk is done. */
  onIssued?: () => void;
}) {
  useUiLanguage();
  const receipt = useRef<ComponentRef<typeof YStack>>(null);
  useLayoutEffect(() => {
    if (!(receipt.current instanceof HTMLElement)) return;
    receipt.current.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <YStack
      ref={receipt}
      flexShrink={0}
      minHeight={0}
      gap="$lg"
      width="100%"
      minWidth={0}
      className="arrival-stage"
      data-testid="arrival-success"
    >
      {!headingInShell && (
        <XStack alignItems="center" gap="$sm">
          <SuccessMark compact />
          <Text fontSize={20} fontWeight="700" role="status">
            {translateUi('Nhận phòng thành công')}
          </Text>
        </XStack>
      )}
      <Text fontSize={12} muted>
        {referenceLabel ?? translateUi('Đặt phòng {0}', bookingCode)}
      </Text>
      {rooms
        .filter((room) => room.reservationId)
        .map((room) => (
          <StayReceipt
            key={room.reservationId}
            appearance="plain"
            dependencies={dependencies}
            room={room}
            timeZone={timeZone}
            credential={credential?.reservationId === room.reservationId ? credential : undefined}
            autoGenerate={autoGenerateQr}
            onPrint={onIssued}
          />
        ))}
      <ContentDialogActions>
        <Button
          width="100%"
          disabled={busy}
          onPress={() => {
            onIssued?.();
            onDone();
          }}
        >
          {doneLabel ?? translateUi('Về lưu trú')}
        </Button>
      </ContentDialogActions>
    </YStack>
  );
}
