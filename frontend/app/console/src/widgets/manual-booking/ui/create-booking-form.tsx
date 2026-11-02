import { useEffect, useRef, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Form, ToastNotice, useForm } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { STAY_CHECK_IN_OUT_DEFAULT, stayCheckInOutQueryOptions } from '@repo/entities/configuration';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import { defaultCheckInTime, takenBookerPhone, withExistingBooker } from '@repo/entities/booking';
import {
  createBookingFieldErrors,
  createBookingFieldOrder,
  createBookingMutationOptions,
  createBookingInputSchema,
  bookingStayProblem,
  type CreateBookingDependencies,
  type CreateBookingInput,
} from '@repo/features/create-booking';
import { addDays, translateFieldErrors, zonedDate, zonedTime } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { newIdempotencyKey, requestError } from '@/shared/lib';
import { BLANK_ROOM, draftStay, useBookingDraft } from '../model/booking-draft';
import { useBookingDeposit } from '../model/use-booking-deposit';
import { useBookingQuote } from '../model/use-booking-quote';
import { useTakenBookerPhone } from '../model/use-taken-booker-phone';
import { BookingFormFields } from './booking-form-fields';
import { DepositFailedDialog } from './deposit-failed-dialog';
import { DepositSection } from './deposit-section';
import { TakenBookerPhoneDialog } from './taken-booker-phone-dialog';

/**
 * C06: new booking drawer in the Console form system. Sections follow the reservation flow of OPERA Cloud
 * ("Look To Book") and Mews ("New reservation"): who books, when they stay, the channel, rooms, pricing and notes;
 * the primary action sits in the drawer footer. The current quote includes the applied voucher. The body is the one
 * the edit drawer shares (`BookingFormFields`).
 */
export function CreateBookingForm({
  dependencies: d,
  timeZone,
  can,
  onPending,
  onDirty,
  onCreated,
  onClose,
  children,
}: {
  dependencies: CreateBookingDependencies;
  timeZone: string;
  can: (permission: string) => boolean;
  onPending: (value: boolean) => void;
  onDirty: (value: boolean) => void;
  onCreated: (id: string) => void;
  /** Asks to close; the caller confirms first when the form holds unsaved input. */
  onClose: () => void;
  /** Dialogs the caller stacks above the drawer (the leave confirmation). */
  children?: ReactNode;
}) {
  const { t, message } = useConsoleText();
  const now = Date.now();
  const today = zonedDate(now, timeZone);
  // The hotel's standard times (`stay.check_in_out`, B35) until staff change them for this booking.
  const stayTimes = useQuery({
    ...stayCheckInOutQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: can('configuration.business_policy.read'),
  });
  const standard = stayTimes.data ?? STAY_CHECK_IN_OUT_DEFAULT;
  const draft = useBookingDraft(
    {
      start: today,
      end: addDays(today, 1),
      source: 'DIRECT',
      name: '',
      phone: '',
      email: '',
      guestId: '',
      bookingForOther: false,
      stayingName: '',
      stayingPhone: '',
      rooms: [BLANK_ROOM],
      note: '',
      voucher: '',
      appliedVoucher: '',
    },
    {
      // B86: today starts no earlier than now, rounded up to the next quarter hour.
      startTime: (start) => defaultCheckInTime(start, standard.checkIn, now, timeZone),
      endTime: standard.checkOut,
    },
  );
  const create = useMutation(createBookingMutationOptions(d));
  const deposit = useBookingDeposit({ dependencies: d, can, onDone: onCreated });
  // A typed booker's phone held by another guest: the desk picks that guest or edits the phone.
  const phoneTaken = useTakenBookerPhone<CreateBookingInput>();
  const sending = useRef(false);
  const intent = useRef<{ fingerprint: string; key: string } | null>(null);
  const send = (value: CreateBookingInput) => {
    if (sending.current) return;
    const fingerprint = JSON.stringify(value);
    if (intent.current?.fingerprint !== fingerprint) intent.current = { fingerprint, key: newIdempotencyKey() };
    sending.current = true;
    draft.setStartTime(zonedTime(value.checkIn, timeZone));
    create.mutate(
      { ...value, idempotencyKey: intent.current.key },
      {
        onSuccess: (booking) => {
          // `sending` stays set: the booking exists, so nothing may send it again while its deposit is taken.
          intent.current = null;
          deposit.collect(booking);
        },
        onError: (error) => {
          sending.current = false;
          phoneTaken.report(error, value);
        },
      },
    );
  };
  /** Every way of sending checks the deposit first: a refused amount must never become a booking without it. */
  const submit = (value: CreateBookingInput) => deposit.form.submit(() => send(value));
  const types = useQuery({ ...roomTypeCollectionQueryOptions(d), enabled: can('property.room_type.read') });
  const { checkIn, checkOut } = draftStay(draft, timeZone);
  const input = {
    checkIn,
    checkOut,
    source: draft.source,
    status: 'CONFIRMED' as const,
    ...(draft.appliedVoucher ? { voucherCode: draft.appliedVoucher } : {}),
    rooms: draft.rooms.map(({ roomTypeId, ratePlan }) => ({ roomTypeId, ratePlan })),
    ...(draft.guestId
      ? { bookerGuestId: draft.guestId }
      : {
          booker: {
            fullName: draft.name.trim(),
            ...(draft.phone.trim() ? { phone: draft.phone.trim() } : {}),
            ...(draft.email.trim() ? { email: draft.email.trim() } : {}),
          },
        }),
    ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    bookingForOther: draft.bookingForOther,
    ...(draft.bookingForOther
      ? {
          stayingGuest: {
            fullName: draft.stayingName.trim(),
            ...(draft.stayingPhone.trim() ? { phone: draft.stayingPhone.trim() } : {}),
          },
        }
      : {}),
  };
  const parsed = createBookingInputSchema.safeParse(input);
  const busy = create.isPending || deposit.charging;
  useEffect(() => {
    onPending(busy);
    return () => onPending(false);
  }, [busy, onPending]);
  const dirty = draft.dirty || deposit.dirty;
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const price = useBookingQuote({
    client: d.client,
    sessionScope: d.sessionScope,
    accommodationId: d.accommodationId,
    timeZone,
    draft,
  });
  const stayProblem = bookingStayProblem(create.error);
  const stayValue = JSON.stringify([checkIn, checkOut, input.rooms]);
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
  });
  return (
    <Form
      form={form}
      onSubmit={() => {
        if (can('booking.booking.create') && parsed.success && price.loaded && !draft.voucherUnapplied)
          submit(parsed.data);
      }}
    >
      <DesktopOverlay
        showClose
        title={t('Tạo đặt phòng')}
        onClose={onClose}
        contentGap={28}
        footer={
          <>
            <Button intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </Button>
            {/* The current quote still loading or failed to load (its retry is in the price section) keeps the action locked. */}
            <Form.Submit
              component={Button}
              blocked={!can('booking.booking.create') && t('Bạn không có quyền thực hiện thao tác này.')}
              disabled={price.canQuote && !price.loaded && !price.problem}
              busyLabel={t(deposit.charging ? 'Đang thu cọc…' : 'Đang tạo…')}
            >
              {t('Tạo đặt phòng')}
            </Form.Submit>
          </>
        }
      >
        <BookingFormFields
          draft={draft}
          form={form}
          price={price}
          types={types}
          timeZone={timeZone}
          busy={busy}
          deposit={<DepositSection deposit={deposit} price={price} types={types} busy={busy} />}
        />
        {create.isError && !takenBookerPhone(create.error) && !stayProblem && (
          <ToastNotice
            eventKey={create.error}
            action={
              parsed.success && intent.current?.fingerprint === JSON.stringify(parsed.data)
                ? { label: t('Thử lại'), onPress: () => submit(parsed.data) }
                : undefined
            }
          >
            {message(requestError(create.error))}
          </ToastNotice>
        )}
        {phoneTaken.conflict && (
          <TakenBookerPhoneDialog
            conflict={phoneTaken.conflict}
            onCancel={phoneTaken.clear}
            onUse={({ taken, input: request }) => {
              phoneTaken.clear();
              draft.set({ guestId: taken.guestId, name: taken.guestName });
              submit(withExistingBooker(request, taken.guestId));
            }}
          />
        )}
        {deposit.failure && <DepositFailedDialog deposit={deposit} failure={deposit.failure} />}
        {children}
      </DesktopOverlay>
    </Form>
  );
}
