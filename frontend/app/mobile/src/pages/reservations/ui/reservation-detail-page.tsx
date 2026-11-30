import { ContentDialog } from '@di/ui/option-dialog.native';
import { useMobileHeaderRefresh } from '../../../widgets/mobile-header';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Card,
  DoorOpen,
  Form,
  LoadFailedState,
  LoadingSkeleton,
  QrCode,
  Stack,
  StatusPill,
  Text,
  XStack,
  YStack,
  useForm,
} from '../../../shared/mobile-ui';
import { reservationQueryOptions, type ReservationQr } from '@repo/entities/reservation';
import { roomQueryOptions } from '@repo/entities/property';
import { closeReservationMutationOptions, type CloseReservationDependencies } from '@repo/features/close-reservation';
import { generateReservationQrMutationOptions } from '@repo/features/generate-reservation-qr';
import { reservationExpiryFieldErrors } from '@repo/features/register-reservation';
import { updateReservationExpiryMutationOptions } from '@repo/features/update-reservation-expiry';
import { formatZonedTimeDate, translateFieldErrors } from '@repo/shared/lib';
import {
  isAppInBackground,
  mobileDarkCardFrame,
  subscribeAppForeground,
  useMobileIconFrame,
  useMobileText,
} from '../../../shared/lib';
import { expiryFields, zonedExpiry } from '../lib/zoned-expiry';
import { ExpiryFields } from './expiry-fields';
import { ReservationQrView } from './reservation-qr';

export function ReservationDetailPage({
  dependencies,
  canUpdate,
  canClose,
  canGenerateQr,
  canReadRooms,
  timeZone,
}: {
  dependencies: CloseReservationDependencies;
  canUpdate: boolean;
  /** False for a StayFlow PMS hotel: its stays belong to bookings and close only through booking checkout. */
  canClose: boolean;
  canGenerateQr: boolean;
  canReadRooms: boolean;
  /** The accommodation's zone: the stay ends on the hotel clock, whatever the device zone. */
  timeZone: string;
}) {
  const { t, message, dateLocale, errorText } = useMobileText();
  const { darkFrame } = useMobileIconFrame();
  const { client, sessionScope, accommodationId, reservationId } = dependencies;
  const query = useQuery(reservationQueryOptions(client, sessionScope, accommodationId, reservationId));
  const room = useQuery({
    ...roomQueryOptions(client, sessionScope, accommodationId, query.data?.roomId ?? ''),
    enabled: canReadRooms && Boolean(query.data?.roomId),
  });
  const close = useMutation(closeReservationMutationOptions(dependencies));
  const qr = useMutation(generateReservationQrMutationOptions(dependencies));
  const update = useMutation(updateReservationExpiryMutationOptions(dependencies));
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [now, setNow] = useState(Date.now);
  const [credential, setCredential] = useState<ReservationQr | null>(null);
  const foreground = useRef(!isAppInBackground());
  const resetQr = qr.reset;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const stopWatching = subscribeAppForeground((active) => {
      foreground.current = active;
      if (!active) setCredential(null);
    });
    return () => {
      clearInterval(timer);
      stopWatching();
      resetQr();
    };
  }, [resetQr]);
  const busy = close.isPending || qr.isPending || update.isPending;
  const issueQr = () =>
    qr.mutate(undefined, {
      onSuccess: (result) => {
        if (foreground.current) setCredential(result);
        resetQr();
      },
    });
  const expired = query.data ? Date.parse(query.data.expiresAt) <= now : true;
  const expiresAt = zonedExpiry(date, time, timeZone);
  const unchangedExpiry =
    expiresAt !== null &&
    query.data !== undefined &&
    Date.parse(expiresAt) === Math.floor(Date.parse(query.data.expiresAt) / 60000) * 60000;
  const expiry = useForm({
    errors: translateFieldErrors(reservationExpiryFieldErrors(expiresAt, now), message),
    order: ['expiresAt'],
    busy,
    dirty: !unchangedExpiry,
  });
  useMobileHeaderRefresh({
    visible: !(query.isError && !query.data),
    disabled: query.isFetching || busy,
    onPress: () => {
      void query.refetch();
    },
  });
  return (
    <Stack flexGrow={1} padding={16} paddingHorizontal="$lg" gap={16} backgroundColor="$surfaceWhiteThemed">
      {query.isPending && <LoadingSkeleton variant="detail" />}
      {query.isError && (
        <ToastNotice tone="error" eventKey={query.error}>
          {errorText(query.error)}
        </ToastNotice>
      )}
      {query.isError && !query.data && (
        <LoadFailedState message={t('Chưa tải được lưu trú.')} onRetry={() => void query.refetch()} />
      )}
      {query.data && (
        <>
          <Card
            backgroundColor="$surfaceWhiteThemed"
            borderRadius={16}
            borderWidth={1}
            borderColor="$operationsBorderThemed"
            padding={20}
            gap={16}
            shadowColor="$shadowColor"
            shadowOpacity={0.7}
            shadowOffset={{ width: 0, height: 3 }}
            shadowRadius={8}
            elevation={3}
            overflow="visible"
            $theme-dark={mobileDarkCardFrame}
          >
            <XStack justifyContent="space-between" alignItems="center">
              <XStack gap={10} alignItems="center">
                <Stack
                  width={36}
                  height={36}
                  borderRadius={18}
                  backgroundColor="$mobileIconSurface"
                  alignItems="center"
                  justifyContent="center"
                  $theme-dark={darkFrame}
                >
                  <DoorOpen size={20} color="$actionTextThemed" />
                </Stack>
                <YStack>
                  <Text fontSize={17} lineHeight={22} fontWeight="700" color="$mobileTextPrimary">
                    {room.data ? t('Phòng {0}', room.data.name ?? room.data.code) : t('Chi tiết lưu trú')}
                  </Text>
                  <Text fontSize={12} color="$mobileTextSecondary">
                    {t('Chi tiết lưu trú')}
                  </Text>
                </YStack>
              </XStack>
              <StatusPill compact tone={expired ? 'neutral' : 'success'}>
                {expired ? t('Đã hết hiệu lực') : t('Đang còn hiệu lực')}
              </StatusPill>
            </XStack>

            <YStack backgroundColor="$operationsSurfaceSubtleThemed" borderRadius={12} padding={14} gap={10}>
              <XStack justifyContent="space-between" alignItems="center">
                <Text fontSize={13} color="$mobileTextSecondary">
                  {t('Mã lưu trú')}
                </Text>
                <Text fontSize={14} fontWeight="700" color="$mobileTextPrimary" selectable>
                  {query.data.code}
                </Text>
              </XStack>

              <XStack justifyContent="space-between" alignItems="center">
                <Text fontSize={13} color="$mobileTextSecondary">
                  {t('Thời điểm kết thúc lưu trú')}
                </Text>
                <Text fontSize={13} fontWeight="600" color="$mobileTextPrimary">
                  {formatZonedTimeDate(query.data.expiresAt, dateLocale, timeZone)}
                </Text>
              </XStack>

              {canReadRooms && room.isPending && (
                <Text fontSize={12} color="$mobileTextSecondary">
                  {t('Đang tải thông tin phòng…')}
                </Text>
              )}
              {canReadRooms && room.isError && (
                <ToastNotice eventKey={room.error}>{t('Chưa tải được thông tin phòng.')}</ToastNotice>
              )}
            </YStack>

            {canGenerateQr && !expired && (
              <Button intent="primary" disabled={busy} onPress={issueQr}>
                <QrCode size={18} />
                {qr.isPending ? t('Đang tạo mã…') : t('Tạo mã QR cho khách')}
              </Button>
            )}
          </Card>

          {close.isSuccess && <ToastNotice tone="success">{t('Đã đóng lưu trú.')}</ToastNotice>}
          {update.isSuccess && !close.isSuccess && (
            <ToastNotice tone="success">{t('Đã cập nhật thời điểm kết thúc.')}</ToastNotice>
          )}

          {credential && !expired && (
            <ReservationQrView credential={credential} onHide={() => setCredential(null)} timeZone={timeZone} />
          )}

          {canUpdate && !expired && (
            <Card
              backgroundColor="$surfaceWhiteThemed"
              borderRadius={16}
              borderWidth={1}
              borderColor="$operationsBorderThemed"
              padding={16}
              gap={12}
              shadowColor="$shadowColor"
              shadowOpacity={0.7}
              shadowOffset={{ width: 0, height: 3 }}
              shadowRadius={8}
              elevation={3}
              overflow="visible"
              $theme-dark={mobileDarkCardFrame}
            >
              <Text fontSize={15} fontWeight="700" color="$mobileTextPrimary">
                {t('Cập nhật lưu trú')}
              </Text>
              {editing ? (
                <Form
                  form={expiry}
                  onSubmit={() => {
                    if (expiresAt)
                      update.mutate(
                        { expiresAt },
                        {
                          onSuccess: () => {
                            setCredential(null);
                            resetQr();
                            setEditing(false);
                            // B14: the guest's QR keeps its old expiry, so a new one is issued right away.
                            if (canGenerateQr) issueQr();
                          },
                        },
                      );
                  }}
                >
                  <ContentDialog
                    title={t('Đổi thời điểm kết thúc')}
                    onClose={() => {
                      if (!busy) setEditing(false);
                    }}
                    footer={
                      <Stack gap={8}>
                        <Form.Submit requireDirty>
                          {update.isPending ? t('Đang lưu…') : t('Lưu thời điểm kết thúc')}
                        </Form.Submit>
                        <Button intent="ghost" disabled={busy} onPress={() => setEditing(false)}>
                          {t('Hủy thay đổi')}
                        </Button>
                      </Stack>
                    }
                  >
                    <ExpiryFields
                      date={date}
                      time={time}
                      onDate={setDate}
                      onTime={setTime}
                      timeZone={timeZone}
                      disabled={busy}
                    />
                    {update.isError && (
                      <ToastNotice tone="error" eventKey={update.error}>
                        {errorText(update.error)}
                      </ToastNotice>
                    )}
                  </ContentDialog>
                </Form>
              ) : (
                <Button
                  intent="outline"
                  disabled={busy}
                  onPress={() => {
                    const current = expiryFields(query.data.expiresAt, timeZone);
                    setDate(current.date);
                    setTime(current.time);
                    setConfirm(false);
                    expiry.reset();
                    setEditing(true);
                  }}
                >
                  {t('Đổi thời điểm kết thúc')}
                </Button>
              )}
              {canClose && confirm ? (
                <ContentDialog
                  title={t('Đóng lưu trú này?')}
                  onClose={() => {
                    if (!busy) setConfirm(false);
                  }}
                  footer={
                    <Stack gap={8}>
                      <Button
                        intent="danger"
                        disabled={busy}
                        onPress={() =>
                          close.mutate(undefined, {
                            onSuccess: () => {
                              setCredential(null);
                              resetQr();
                              setConfirm(false);
                            },
                          })
                        }
                      >
                        {close.isPending ? t('Đang đóng…') : t('Xác nhận đóng lưu trú')}
                      </Button>
                      <Button intent="ghost" disabled={busy} onPress={() => setConfirm(false)}>
                        {t('Giữ lưu trú')}
                      </Button>
                    </Stack>
                  }
                >
                  <Text>
                    {t('Khách sẽ mất quyền truy cập dịch vụ của lưu trú này. Thao tác không xóa bản ghi lưu trú.')}
                  </Text>
                  {close.error && (
                    <ToastNotice tone="error" eventKey={close.error}>
                      {errorText(close.error)}
                    </ToastNotice>
                  )}
                </ContentDialog>
              ) : (
                canClose && (
                  <Button
                    intent="outline"
                    disabled={busy}
                    onPress={() => {
                      setEditing(false);
                      setConfirm(true);
                    }}
                  >
                    {t('Đóng lưu trú')}
                  </Button>
                )
              )}
            </Card>
          )}
        </>
      )}
      {!editing && !confirm && (close.error || qr.error || update.error) && (
        <ToastNotice tone="error" eventKey={close.error ?? qr.error ?? update.error}>
          {errorText(close.error ?? qr.error ?? update.error)}
        </ToastNotice>
      )}
    </Stack>
  );
}
