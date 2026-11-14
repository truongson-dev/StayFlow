import { Pagination } from '@di/ui/pager.native';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Card,
  FormSection,
  InteractionRow,
  Check,
  FieldGroup,
  Form,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  useForm,
} from '../../../shared/mobile-ui';
import { roomsQueryOptions, type Room } from '@repo/entities/property';
import type { Reservation, ReservationQr } from '@repo/entities/reservation';
import {
  registerReservationFieldErrors,
  registerReservationFieldOrder,
  registerReservationMutationOptions,
  type RegisterReservationDependencies,
} from '@repo/features/register-reservation';
import { formatZonedTimeDate, translateFieldErrors } from '@repo/shared/lib';
import { isAppInBackground, mobileDarkCardFrame, subscribeAppForeground, useMobileText } from '../../../shared/lib';
import { zonedExpiry } from '../lib/zoned-expiry';
import { ExpiryFields } from './expiry-fields';
import { ReservationQrView } from './reservation-qr';

export function RegisterReservationPage({
  dependencies,
  canReadRooms,
  onPageChange,
  onOpen,
  timeZone,
}: {
  dependencies: RegisterReservationDependencies;
  canReadRooms: boolean;
  onPageChange?: () => void;
  onOpen?: (id: string) => void;
  /** The accommodation's zone: the stay ends on the hotel clock, whatever the device zone. */
  timeZone: string;
}) {
  const { t, message, dateLocale, errorText } = useMobileText();
  const [page, setPage] = useState(0);
  const [room, setRoom] = useState<Room | null>(null);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [created, setCreated] = useState<Reservation | null>(null);
  const [credential, setCredential] = useState<ReservationQr | null>(null);
  const foreground = useRef(!isAppInBackground());
  const { client, sessionScope, accommodationId } = dependencies;
  const rooms = useQuery({
    ...roomsQueryOptions(client, sessionScope, accommodationId, { page, size: 20 }),
    enabled: canReadRooms && !created,
  });
  const mutation = useMutation(registerReservationMutationOptions(dependencies));
  const reset = mutation.reset;
  useEffect(() => {
    const stopWatching = subscribeAppForeground((active) => {
      foreground.current = active;
      if (!active) setCredential(null);
    });
    return () => {
      stopWatching();
      reset();
    };
  }, [reset]);
  const expiresAt = zonedExpiry(date, time, timeZone);
  const input = { roomId: room?.id ?? '', expiresAt: expiresAt ?? '' };
  const form = useForm({
    errors: translateFieldErrors(
      registerReservationFieldErrors({ roomId: input.roomId, expiresAt, now: Date.now() }),
      message,
    ),
    order: registerReservationFieldOrder,
    busy: mutation.isPending,
  });
  return (
    <Stack flexGrow={1} padding={16} paddingHorizontal="$lg" gap={16} backgroundColor="$surfaceWhiteThemed">
      {created ? (
        <>
          <Card
            backgroundColor="$surfaceWhiteThemed"
            borderRadius={16}
            borderWidth={1}
            borderColor="$operationsBorderThemed"
            padding={20}
            gap={14}
            shadowColor="$shadowColor"
            shadowOpacity={0.7}
            shadowOffset={{ width: 0, height: 3 }}
            shadowRadius={8}
            elevation={3}
            overflow="visible"
            $theme-dark={mobileDarkCardFrame}
          >
            <FormSection title={t('Đã tạo lưu trú')}>
              <Text selectable>{t('Mã lưu trú: {0}', created.code)}</Text>
              <Text>{t('Phòng: {0}', room?.name ?? room?.code ?? created.roomId)}</Text>
              <Text>{t('Kết thúc: {0}', formatZonedTimeDate(created.expiresAt, dateLocale, timeZone))}</Text>
              {onOpen && (
                <Button
                  intent="outline"
                  onPress={() => {
                    reset();
                    onOpen(created.id);
                  }}
                >
                  {t('Xem chi tiết lưu trú')}
                </Button>
              )}
            </FormSection>
          </Card>
          {credential && (
            <ReservationQrView credential={credential} onHide={() => setCredential(null)} timeZone={timeZone} />
          )}
        </>
      ) : (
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
          <Form
            form={form}
            onSubmit={() => {
              mutation.mutate(input, {
                onSuccess: (result) => {
                  setCreated(result.reservation);
                  if (foreground.current) setCredential(result.guestCredential);
                  reset();
                },
              });
            }}
          >
            <Text fontWeight="600" fontSize={15} color="$mobileTextPrimary">
              {t('Chọn phòng')}
            </Text>
            {canReadRooms && rooms.isPending && <LoadingSkeleton />}
            {canReadRooms && rooms.isError && (
              <ToastNotice
                tone="error"
                eventKey={rooms.error}
                action={{
                  label: t('Tải lại phòng'),
                  onPress: () => {
                    void rooms.refetch();
                  },
                }}
              >
                {errorText(rooms.error)}
              </ToastNotice>
            )}
            {canReadRooms && rooms.isError && !rooms.data && (
              <LoadFailedState message={t('Chưa tải được danh sách phòng.')} onRetry={() => void rooms.refetch()} />
            )}
            {(!canReadRooms || room || rooms.data) && (
              <FieldGroup name="roomId" label={t('Chọn phòng')} gap={12}>
                <Stack gap={12}>
                  {!canReadRooms && <Text>{t('Bạn cần quyền xem danh mục phòng để chọn phòng tạo lưu trú.')}</Text>}
                  {room && <Text>{t('Đã chọn: {0}', room.name ?? room.code)}</Text>}
                  {rooms.data?.items.map((item) => (
                    <InteractionRow
                      key={item.id}
                      intent={room?.id === item.id ? 'secondary' : 'ghost'}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: room?.id === item.id }}
                      disabled={mutation.isPending}
                      onPress={() => setRoom(item)}
                    >
                      <Text flex={1} fontSize={14}>
                        {item.name ?? item.code}
                      </Text>
                      {room?.id === item.id && <Check size={18} color="$primary" />}
                    </InteractionRow>
                  ))}
                  {rooms.data?.items.length === 0 && <Text color="$muted">{t('Không có phòng đang hoạt động.')}</Text>}
                </Stack>
              </FieldGroup>
            )}
            {rooms.data && (
              <Stack paddingBottom={48}>
                <Pagination
                  page={page}
                  hasNext={rooms.data.hasNext}
                  disabled={rooms.isFetching || mutation.isPending}
                  onPage={(next) => {
                    setPage(next);
                    if (next !== page) onPageChange?.();
                  }}
                />
              </Stack>
            )}
            <ExpiryFields
              date={date}
              time={time}
              onDate={setDate}
              onTime={setTime}
              timeZone={timeZone}
              disabled={mutation.isPending}
            />
            {mutation.isError && (
              <ToastNotice tone="error" eventKey={mutation.error}>
                {errorText(mutation.error)}
              </ToastNotice>
            )}
            <Form.Submit>{mutation.isPending ? t('Đang tạo…') : t('Tạo lưu trú và mã QR')}</Form.Submit>
          </Form>
        </Card>
      )}
    </Stack>
  );
}
