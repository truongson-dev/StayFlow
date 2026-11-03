import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  DescriptionGrid,
  Form,
  FormSection,
  LoadFailedState,
  StatusPill,
  Text,
  ToastNotice,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import {
  bookingQueryOptions,
  roomsNeedingNewQr,
  takenBookerPhone,
  withExistingBooker,
  type BookingDetail,
} from '@repo/entities/booking';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import { bookingFoliosQueryOptions } from '@repo/entities/folio';
import { bookingStayProblem, createBookingFieldErrors, createBookingFieldOrder } from '@repo/features/create-booking';
import {
  previewBookingUpdateMutationOptions,
  updateBookingMutationOptions,
  type BookingEditPreview,
  type UpdateBookingDependencies,
  type UpdateBookingInput,
} from '@repo/features/update-booking';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError } from '@/shared/lib';
import { useBookingDraft } from '../model/booking-draft';
import {
  bookingEditScope,
  editBookingInput,
  parseEditBooking,
  savedBookingTimes,
  savedBookingValues,
} from '../model/edit-booking-input';
import { useBookingQuote } from '../model/use-booking-quote';
import { useTakenBookerPhone } from '../model/use-taken-booker-phone';
import { BookingEditReview } from './booking-edit-review';
import { BookingFormFields } from './booking-form-fields';
import { DiscardDraftDialog } from './discard-draft-dialog';
import { ExtendedStayQr } from './extended-stay-qr';
import { PaymentPanel } from './payment-panel';
import { RefundPanel } from './refund-panel';
import { TakenBookerPhoneDialog } from './taken-booker-phone-dialog';

export function EditBookingDialog({
  client,
  sessionScope,
  accommodationId,
  bookingId,
  timeZone,
  can,
  managedStays = true,
  onOpenReservation,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  bookingId: string;
  timeZone: string;
  can: (permission: string) => boolean;
  /** Native or unresolved PMS mode owns in-house operations in Reservation, irrespective of read permission. */
  managedStays?: boolean;
  onOpenReservation?: (reservationId: string) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const dependencies = { client, sessionScope, accommodationId, queryClient };
  const booking = useQuery(bookingQueryOptions(client, sessionScope, accommodationId, bookingId));
  if (booking.data)
    return (
      <EditBookingForm
        key={bookingId}
        booking={booking.data}
        dependencies={dependencies}
        timeZone={timeZone}
        can={can}
        managedStays={managedStays}
        onOpenReservation={onOpenReservation}
        onClose={onClose}
      />
    );
  return (
    <DesktopOverlay showClose title={t('Sửa đặt phòng')} onClose={onClose}>
      {booking.isPending && <Text muted>{t('Đang tải đặt phòng…')}</Text>}
      {booking.isError && (
        <>
          <ToastNotice eventKey={booking.error}>{message(requestError(booking.error))}</ToastNotice>
          <LoadFailedState message={t('Chưa tải được đặt phòng.')} onRetry={() => void booking.refetch()} />
        </>
      )}
    </DesktopOverlay>
  );
}

/**
 * The edit drawer: the new-booking form's body (`BookingFormFields`) filled with the saved booking, in two explicit
 * steps: edit a draft, then confirm the server's quote. Saving never records a payment/refund.
 */
function EditBookingForm({
  booking: initial,
  dependencies: d,
  timeZone,
  can,
  managedStays,
  onOpenReservation,
  onClose,
}: {
  booking: BookingDetail;
  dependencies: UpdateBookingDependencies;
  timeZone: string;
  can: (permission: string) => boolean;
  managedStays: boolean;
  onOpenReservation?: (reservationId: string) => void;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  // A refetch must not replace an operator's unsaved draft; version is captured with that draft.
  const [booking] = useState(initial);
  const scope = bookingEditScope(booking, managedStays);
  const beforeArrival = scope === 'all';
  // Native or unresolved PMS mode owns in-house operations in Reservation.
  const canonicalInHouse = scope === 'note';
  const editable = beforeArrival || booking.status === 'CHECKED_IN';
  const draft = useBookingDraft(savedBookingValues(booking, timeZone), savedBookingTimes(booking, timeZone));
  const [review, setReview] = useState<{ input: UpdateBookingInput; quote: BookingEditPreview | null } | null>(null);
  const [saved, setSaved] = useState<BookingDetail | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [paymentPending, setPaymentPending] = useState(false);
  const [settlement, setSettlement] = useState<'payment' | 'refund' | null>(null);
  const preview = useMutation(previewBookingUpdateMutationOptions(d));
  const update = useMutation(updateBookingMutationOptions(d));
  // A typed booker's phone held by another guest: the desk picks that guest or edits the phone.
  const phoneTaken = useTakenBookerPhone<UpdateBookingInput>();
  const types = useQuery({
    ...roomTypeCollectionQueryOptions(d, { includeInactive: true }),
    enabled: can('property.room_type.read'),
  });
  const folios = useQuery({
    ...bookingFoliosQueryOptions(d.client, d.sessionScope, d.accommodationId, booking.id),
    enabled: !!saved && can('billing.folio.read'),
  });
  const busy = preview.isPending || update.isPending || paymentPending;
  // The server's preview is the price of the edit; the form's own quote shows only what the changes would reprice.
  const price = useBookingQuote({
    client: d.client,
    sessionScope: d.sessionScope,
    accommodationId: d.accommodationId,
    timeZone,
    draft,
    bookingId: booking.id,
    active: beforeArrival && draft.repriced,
  });
  const input = editBookingInput(booking, draft, scope, timeZone);
  const parsed = parseEditBooking(input, draft, scope, timeZone);
  const stayProblem = bookingStayProblem(preview.error ?? update.error);
  const stayValue = JSON.stringify([draft.start, draft.end, draft.startTime, draft.endTime, draft.rooms]);
  const form = useForm({
    errors: translateFieldErrors(
      {
        ...createBookingFieldErrors(parsed.error, draft.voucherUnapplied),
        ...(price.problem ? { [price.problem.field]: price.problem.message } : {}),
      },
      message,
    ),
    server: stayProblem ? { ...stayProblem, message: message(stayProblem.message) } : null,
    values: { stay: stayValue, checkIn: stayValue, checkOutDate: stayValue, checkOut: stayValue },
    order: createBookingFieldOrder,
    busy,
    dirty: draft.dirty,
  });
  const blocked =
    !editable || !can('booking.booking.update') || (beforeArrival && !can('billing.folio.read'))
      ? t('Đặt phòng đã thay đổi hoặc bạn không có quyền thực hiện thao tác này.')
      : null;
  const requestReview = (request: UpdateBookingInput) => {
    update.reset();
    if (!beforeArrival) setReview({ input: request, quote: null });
    else
      preview.mutate(request, {
        onSuccess: (quote) => setReview({ input: request, quote }),
        onError: (error) => {
          phoneTaken.report(error, request);
        },
      });
  };
  const close = () => {
    if (!busy) {
      if (draft.dirty && !saved) setLeaving(true);
      else onClose();
    }
  };
  const money = (amount: number) => formatMoney(amount, intl);
  // Accounts stay separate: money owed on one room's account never hides money to give back on another's.
  const balances = canonicalInHouse
    ? []
    : (folios.data?.folios.map(({ folio }) => folio.balance) ?? (saved?.folio ? [saved.folio.balance] : []));
  const due = balances.filter((balance) => balance > 0).reduce((sum, balance) => sum + balance, 0);
  const excess = balances.filter((balance) => balance < 0).reduce((sum, balance) => sum - balance, 0);
  const extendedRooms = saved ? roomsNeedingNewQr(booking, saved) : [];
  const error = preview.error ?? update.error;
  return (
    <Form
      form={form}
      onSubmit={() => {
        if (parsed.success && !blocked && !draft.voucherUnapplied) requestReview(parsed.data);
      }}
    >
      <DesktopOverlay
        key={saved ? 'saved' : review ? 'review' : 'edit'}
        showClose
        title={saved ? t('Đã cập nhật đặt phòng') : review ? t('Kiểm tra thay đổi') : t('Sửa đặt phòng')}
        onClose={close}
        contentGap={28}
        footer={
          saved ? (
            <Button disabled={busy} onPress={onClose}>
              {t('Xong')}
            </Button>
          ) : review ? (
            <>
              <Button
                intent="outline"
                disabled={busy}
                onPress={() => {
                  setReview(null);
                  update.reset();
                }}
              >
                {t('Tiếp tục chỉnh sửa')}
              </Button>
              <Button
                disabled={busy}
                onPress={() =>
                  update.mutate(
                    { ...review.input, ...(review.quote ? { confirmationToken: review.quote.confirmationToken } : {}) },
                    {
                      onSuccess: setSaved,
                      onError: (failure) => {
                        setReview(null);
                        phoneTaken.report(failure, review.input);
                      },
                    },
                  )
                }
              >
                {t(busy ? 'Đang lưu…' : 'Xác nhận lưu thay đổi')}
              </Button>
            </>
          ) : (
            <>
              <Button intent="outline" disabled={busy} onPress={close}>
                {t('Hủy')}
              </Button>
              {/* Unchanged stays locked (edit form). */}
              <Form.Submit component={Button} requireDirty blocked={blocked} busyLabel={t('Đang kiểm tra…')}>
                {t('Xem thay đổi')}
              </Form.Submit>
            </>
          )
        }
      >
        <XStack alignItems="center" justifyContent="space-between">
          <YStack gap={4}>
            <Text muted fontSize={12}>
              {t('Mã đặt phòng')}
            </Text>
            <Text fontWeight="600" fontSize={14}>
              {booking.code}
            </Text>
          </YStack>
          <StatusPill tone="neutral">{t(saved ? 'Đã lưu' : review ? 'Chưa lưu' : 'Chỉnh sửa')}</StatusPill>
        </XStack>
        {error && !takenBookerPhone(error) && !stayProblem && (
          <ToastNotice eventKey={error}>{message(requestError(error))}</ToastNotice>
        )}
        {saved ? (
          <>
            <Text>{t('Thay đổi đã được lưu. Các khoản đã thu vẫn được giữ nguyên.')}</Text>
            {extendedRooms.length > 0 && (
              <FormSection title={t('QR mới sau gia hạn')}>
                <Text muted>{t('QR cũ hết hạn theo giờ trả phòng cũ. Đưa QR mới cho khách quét lại.')}</Text>
                {can('reservation.qr.generate') ? (
                  extendedRooms.map((room) => (
                    <ExtendedStayQr
                      key={room.id}
                      dependencies={{ ...d, reservationId: room.reservationId! }}
                      roomCode={room.roomCode ?? ''}
                      timeZone={timeZone}
                    />
                  ))
                ) : (
                  <Text>{t('Cần người có quyền tạo QR cấp mã mới cho khách.')}</Text>
                )}
              </FormSection>
            )}
            {balances.length > 0 && (
              <DescriptionGrid
                items={[
                  ...(due > 0 || excess === 0 ? [[t('Còn phải thu'), money(due)] as const] : []),
                  ...(excess > 0 ? [[t('Khoản dư cần xử lý'), money(excess)] as const] : []),
                ]}
              />
            )}
            {!canonicalInHouse && (
              <Text muted>{t('Thu thêm hoặc hoàn tiền là thao tác riêng, không tự thực hiện khi lưu.')}</Text>
            )}
            {due > 0 && can('billing.payment.create') && !settlement && (
              <Button onPress={() => setSettlement('payment')}>{t('Thu thêm')}</Button>
            )}
            {excess > 0 && can('billing.payment.refund') && !settlement && (
              <Button onPress={() => setSettlement('refund')}>{t('Hoàn tiền')}</Button>
            )}
            {settlement === 'payment' && (
              <PaymentPanel
                dependencies={d}
                bookingId={booking.id}
                canPay={can('billing.payment.create')}
                onPending={setPaymentPending}
              />
            )}
            {settlement === 'refund' && (
              <RefundPanel dependencies={d} bookingId={booking.id} timeZone={timeZone} onPending={setPaymentPending} />
            )}
          </>
        ) : review ? (
          <BookingEditReview
            quote={review.quote}
            booker={[draft.name, draft.phone].filter(Boolean).join(' · ')}
            staying={
              beforeArrival && draft.bookingForOther
                ? [draft.stayingName, draft.stayingPhone].filter(Boolean).join(' · ')
                : undefined
            }
            checkIn={formatDateTime(review.input.checkIn ?? booking.checkIn, intl, timeZone)}
            checkOut={formatDateTime(review.input.checkOut ?? booking.checkOut, intl, timeZone)}
            rooms={draft.rooms
              .map((room) =>
                [types.data?.find((type) => type.id === room.roomTypeId)?.name ?? room.roomTypeId, room.roomCode]
                  .filter(Boolean)
                  .join(' · '),
              )
              .join(', ')}
            note={draft.note}
          />
        ) : (
          <>
            {beforeArrival && !can('billing.folio.read') && (
              <Text muted>{t('Cần quyền xem hóa đơn để kiểm tra giá trước khi sửa đặt phòng.')}</Text>
            )}
            <BookingFormFields
              draft={draft}
              form={form}
              price={price}
              types={types}
              timeZone={timeZone}
              busy={busy}
              scope={scope}
              canChangeRoomCount={false}
              roomAssignment
              contactNote={t('Chỉ đổi người trong đặt phòng này; hồ sơ khách đã lưu không thay đổi.')}
              stayNote={
                scope === 'check-out' ? t('Khách đã nhận phòng: chỉ gia hạn trả phòng và sửa ghi chú.') : undefined
              }
              stays={
                canonicalInHouse && (
                  <FormSection
                    title={t('Quản lý lưu trú')}
                    description={t('Gia hạn, đổi phòng và thanh toán được quản lý riêng cho từng lưu trú.')}
                  >
                    {booking.rooms
                      .filter((room) => onOpenReservation && room.status === 'IN_HOUSE' && room.reservationId)
                      .map((room) => (
                        <Button
                          key={room.id}
                          intent="outline"
                          compactAction
                          disabled={busy || draft.dirty}
                          onPress={() => {
                            if (room.reservationId) onOpenReservation?.(room.reservationId);
                          }}
                        >
                          {room.roomCode
                            ? t('Phòng {0}', room.roomCode)
                            : (types.data?.find((type) => type.id === room.roomTypeId)?.name ?? t('Lưu trú'))}
                        </Button>
                      ))}
                  </FormSection>
                )
              }
            />
          </>
        )}
        {phoneTaken.conflict && (
          <TakenBookerPhoneDialog
            conflict={phoneTaken.conflict}
            onCancel={phoneTaken.clear}
            onUse={({ taken, input: request }) => {
              phoneTaken.clear();
              draft.set({ guestId: taken.guestId, name: taken.guestName });
              requestReview(withExistingBooker(request, taken.guestId));
            }}
          />
        )}
        {leaving && <DiscardDraftDialog onKeep={() => setLeaving(false)} onDiscard={onClose} />}
      </DesktopOverlay>
    </Form>
  );
}
