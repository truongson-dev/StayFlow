import { useEffect, useLayoutEffect, useId, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bed,
  Clipboard,
  Wallet,
  Button,
  Checkbox,
  FieldGroup,
  Form,
  Label,
  LoadFailedState,
  ChoicePicker,
  SuccessMark,
  Text,
  ToastNotice,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose, InfoStrip } from '@di/ui/desktop.web';
import { ProgressSteps } from '@di/ui/progress-steps.web';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import {
  bookingQueryOptions,
  checkoutQueryOptions,
  earlyDepartureAsked,
  inspectionChoice,
  lateSurchargeAsked,
  lateSurchargeDue,
  parseChargeLines,
  type ChargeLineDraft,
} from '@repo/entities/booking';
import { hasPendingCash, serviceOrderCollectionQueryOptions } from '@repo/entities/service-order';
import { folioQueryOptions, bookingFoliosQueryOptions } from '@repo/entities/folio';
import {
  bookingCheckoutChargesFieldErrors,
  bookingCheckoutFieldOrder,
  bookingCheckoutKeyFieldErrors,
  checkOutStayInputSchema,
  checkOutStayMutationOptions,
  recordedChargeDecision,
  recordedChargeLines,
  type CheckOutStayInput,
} from '@repo/features/check-out-stay';
import { createCheckOutProcess, type CheckOutProcessPort } from '@repo/features/check-out-process';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, newIdempotencyKey, requestError } from '@/shared/lib';
import type { ReservationActionDialogProps } from '../model/types';
import { CheckoutPendingCash } from './checkout-pending-cash';
import { CheckoutInspectionReport } from './checkout-inspection-report';
import { CheckoutInspectionStatus } from './checkout-inspection-status';
import { CheckoutExtrasFields } from './checkout-extras-fields';
import { CheckoutOverdue } from './checkout-overdue';
import { CheckoutLateChoice, type LateChoice } from './checkout-late-choice';
import { CheckoutChat } from './checkout-chat';
import { CancelCheckoutDialog, CheckoutActionsMenu } from './checkout-actions';

/** One booking departure, including every room still in house. Reuses the room workflow's evidence, fee editor and settlement. */
export function BookingCheckoutDialog({
  client,
  sessionScope,
  accommodationId,
  bookingId,
  timeZone,
  can,
  onClose,
  renderSettlement,
  onOpenServices,
  checkoutStaffId,
  processSteps,
}: {
  checkoutStaffId?: string;
  /** Where the dialog reports the steps it shows to the BPMN process log. */
  processSteps: CheckOutProcessPort;
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  bookingId: string;
  timeZone: string;
  can: (permission: string) => boolean;
  onClose: () => void;
  renderSettlement: ReservationActionDialogProps['renderSettlement'];
  onOpenServices?: (reservationId: string) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const d = { client, sessionScope, accommodationId, queryClient: useQueryClient() };
  const priced = can('billing.folio.read');
  const booking = useQuery(bookingQueryOptions(client, sessionScope, accommodationId, bookingId));
  const checkout = useQuery({
    ...checkoutQueryOptions(client, sessionScope, accommodationId, bookingId),
    refetchInterval: 5000,
  });
  const folio = useQuery({
    ...folioQueryOptions(client, sessionScope, accommodationId, bookingId),
    enabled: priced,
    refetchInterval: 5000,
  });
  const rooms = booking.data?.rooms.filter((room) => room.status === 'IN_HOUSE') ?? [];
  // No room left in house (or none with a code) names nothing after the dot.
  const roomCodes = rooms
    .map((room) => room.roomCode)
    .filter(Boolean)
    .join(', ');
  const reservationId = rooms.find((room) => room.reservationId)?.reservationId;
  const accounts = useQuery({
    ...bookingFoliosQueryOptions(client, sessionScope, accommodationId, bookingId),
    enabled: priced,
    refetchInterval: 5000,
  });
  const cash = useQuery({
    ...serviceOrderCollectionQueryOptions(d, { bookingId }),
    enabled: can('inventory.service_order.read'),
    refetchInterval: 5000,
  });
  const cashPending =
    can('inventory.service_order.read') && (!cash.isSuccess || cash.isError || cash.data.some(hasPendingCash));
  const [leaving, setLeaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [dirty, setDirty] = useState(false);
  const close = () => {
    if (dirty) setLeaving(true);
    else onClose();
  };
  const mutation = useMutation(checkOutStayMutationOptions(d));
  const lock = useRef(false);
  const keyId = useId();
  const [paymentPending, setPaymentPending] = useState(false);
  const [selected, setSelected] = useState<0 | 1 | 2 | null>(null);
  const [lines, setLines] = useState<ChargeLineDraft[]>([]);
  const [choice, setChoice] = useState<'' | 'fee' | 'none'>('');
  const [lateChoice, setLateChoice] = useState<LateChoice>('');
  const [earlyConfirmed, setEarlyConfirmed] = useState(false);
  const [keyReturned, setKeyReturned] = useState(false);
  const state = checkout.data;
  const workflow = state?.checkout;
  const done = state?.bookingStatus === 'CHECKED_OUT' || !!workflow?.finalizedAt;
  // The desk decides about the inspection: nothing chosen yet, rooms sent to housekeeping (and maybe done), or skipped.
  const inspection = inspectionChoice(workflow);
  const waiting = inspection === 'sent' && !workflow?.inspectionCompletedAt;
  const inspected = inspection === 'skipped' || (inspection === 'sent' && !waiting);
  const step = selected ?? (workflow?.chargesRecordedAt ? 2 : 0);
  const settled = priced
    ? accounts.isSuccess && !accounts.isError && accounts.data.folios.every(({ folio }) => folio.balance === 0)
    : state?.settled === true;
  const busy = mutation.isPending || paymentPending;
  const fresh = booking.isSuccess && checkout.isSuccess && !checkout.isError;
  const unavailable = busy || !fresh || !can('booking.stay.check_out');
  const late =
    lateSurchargeAsked(mutation.error, state?.lateSurcharge) ??
    (step === 1 ? lateSurchargeDue(state?.lateSurcharge) : null);
  const early = earlyDepartureAsked(mutation.error) ?? (step === 1 ? state?.earlyDeparture : null);
  // Each room left on past its check-out shows the nights it owes; the fee step is where the desk confirms them.
  const overdueRooms = (state?.lateSurcharge?.rooms ?? []).flatMap(({ overdue, ...room }) =>
    overdue ? [{ ...room, overdue }] : [],
  );
  const decisions = {
    ...(late ? { applyLateSurcharge: !priced || lateChoice === 'apply' } : {}),
    ...(earlyConfirmed ? { confirmEarlyDeparture: true } : {}),
  };
  // A charge belongs to one room, so a booking with several rooms names it on every line.
  const chargeRooms = (booking.data?.rooms ?? []).filter(
    (room) => room.status === 'IN_HOUSE' || room.status === 'CHECKED_OUT',
  );
  const roomsNamed = chargeRooms.length < 2 || lines.every((line) => line.bookingRoomId);
  const fees = choice === 'none' ? [] : roomsNamed ? parseChargeLines(lines) : null;
  const pendingRooms = booking.data?.rooms.some((room) => room.status === 'PENDING');
  // The fee step asks for a decision, its lines and any policy confirmation; the last step for the returned key.
  const problems =
    step === 1
      ? bookingCheckoutChargesFieldErrors({
          error: choice
            ? checkOutStayInputSchema.safeParse({ bookingId, step: 'charges', lines: fees ?? [], ...decisions }).error
            : null,
          choice,
          linesParsed: !!fees && !(choice === 'fee' && !fees.length),
          earlyUnconfirmed: !!early && !earlyConfirmed,
          lateUndecided: !!late && priced && !lateChoice,
        })
      : step === 2
        ? bookingCheckoutKeyFieldErrors(settled && !keyReturned && !workflow?.keyReturnedAt)
        : {};
  const earlyCheckbox = useRef<ComponentRef<typeof Checkbox>>(null);
  const keyCheckbox = useRef<ComponentRef<typeof Checkbox>>(null);
  const form = useForm({
    errors: translateFieldErrors(problems, message),
    order: bookingCheckoutFieldOrder,
    busy,
  });
  // A press only speaks for the step it was made on: the next step paints clean and shows its errors after its own press.
  const resetForm = form.reset;
  useLayoutEffect(() => resetForm(), [step, resetForm]);
  const blocked =
    !can('booking.stay.check_out') || (step === 1 && !can('billing.folio.adjust'))
      ? t('Bạn không có quyền thực hiện thao tác này.')
      : null;
  // Loading, rooms still pending and cash awaiting handover stay locks (the body says why); the inspection never locks.
  // The dialog reports what it shows, never what the desk saved: the saved facts reach the process log from the server.
  const checkOutProcess = useMemo(
    () => createCheckOutProcess({ accommodationId, port: processSteps }),
    [processSteps, accommodationId],
  );
  const stayKey = rooms.map((room) => room.reservationId ?? room.id).join(',');
  const reporting = fresh && !done && can('booking.stay.check_out') && stayKey !== '';
  const opened = useRef(false);
  useEffect(() => {
    if (!reporting) return;
    if (!opened.current) {
      opened.current = true;
      checkOutProcess.opened(stayKey.split(','), 'reception');
    }
    checkOutProcess.stepShown((['inspection', 'charges', 'payment'] as const)[step]);
  }, [checkOutProcess, reporting, stayKey, step]);
  const locked =
    !fresh ||
    (step === 0
      ? !!pendingRooms
      : step === 1
        ? !inspected || (priced && (!folio.isSuccess || folio.isError))
        : cashPending);
  const advance = () => {
    if (step === 0) {
      if (inspected) review();
      else void run({ bookingId, step: 'inspection-skipped' }, review);
    } else if (step === 1)
      void run({ bookingId, step: 'charges', lines: fees ?? [], ...decisions }, () => {
        setDirty(false);
        setSelected(2);
      });
    else void finish();
  };

  const run = async (input: CheckOutStayInput, after?: () => void) => {
    if (lock.current || unavailable) return;
    lock.current = true;
    try {
      await mutation.mutateAsync(input);
      after?.();
    } catch {
      /* Mutation feedback preserves the current step and draft. */
    } finally {
      lock.current = false;
    }
  };
  const finish = async () => {
    if (lock.current || unavailable || cashPending || !settled || (!workflow?.keyReturnedAt && !keyReturned)) return;
    lock.current = true;
    try {
      if (!workflow?.keyReturnedAt) {
        const current = await mutation.mutateAsync({ bookingId, step: 'key-returned', ...decisions });
        if (!current.checkout?.keyReturnedAt) return;
      }
      await mutation.mutateAsync({ bookingId, step: 'finalize' });
    } catch {
      /* The next read resumes the last committed milestone; never replay an uncertain write. */
    } finally {
      lock.current = false;
    }
  };
  // The recorded charges step is the decision: its lines, or "no fee" when it recorded none.
  const review = () => {
    setSelected(1);
    const saved = !choice && folio.data ? recordedChargeDecision(workflow, folio.data.charges) : null;
    if (saved) {
      setLines(saved.lines);
      setChoice(saved.choice);
    }
  };
  const error = mutation.error ?? checkout.error ?? booking.error ?? (priced ? (folio.error ?? accounts.error) : null);
  return (
    <>
      <Form form={form} onSubmit={advance}>
        <DesktopOverlay
          mode="dialog"
          workflow
          showClose
          title={t('Trả phòng')}
          subtitle={
            booking.data
              ? `${booking.data.code} · ${booking.data.booker.fullName ?? t('Chưa có tên khách')}`
              : undefined
          }
          onClose={close}
          closeDisabled={busy}
          headerActions={
            workflow && !done && !workflow.keyReturnedAt ? (
              <CheckoutActionsMenu onCancel={() => setConfirmCancel(true)} />
            ) : undefined
          }
          footer={
            <>
              <DesktopOverlayClose
                intent="outline"
                disabled={busy}
                onPress={step === 0 || done ? close : step === 2 ? review : () => setSelected(0)}
              >
                {t(step === 0 || done ? 'Để sau' : 'Quay lại')}
              </DesktopOverlayClose>
              {done ? (
                <Button onPress={onClose}>{t('Đóng')}</Button>
              ) : step === 0 ? (
                <>
                  {inspection === 'undecided' && (
                    <Button
                      intent="outline"
                      disabled={locked || unavailable || !!blocked}
                      onPress={() => void run({ bookingId, step: 'inspection-requested' })}
                    >
                      {t('Gửi kiểm phòng')}
                    </Button>
                  )}
                  <Form.Submit component={Button} blocked={blocked} disabled={locked}>
                    {t(inspected ? 'Tiếp tục' : 'Bỏ qua')}
                  </Form.Submit>
                </>
              ) : step === 1 ? (
                <Form.Submit component={Button} blocked={blocked} disabled={locked}>
                  {t('Lưu phí và tiếp tục')}
                </Form.Submit>
              ) : settled ? (
                <Form.Submit component={Button} blocked={blocked} disabled={locked}>
                  {t('Hoàn tất trả phòng')}
                </Form.Submit>
              ) : null}
            </>
          }
        >
          {!fresh ? (
            <LoadFailedState
              message={t(booking.isPending || checkout.isPending ? 'Đang tải…' : 'Chưa tải được thông tin trả phòng.')}
              onRetry={() => void Promise.all([booking.refetch(), checkout.refetch()])}
            />
          ) : done ? (
            <YStack gap={16} alignItems="center">
              <SuccessMark compact solid />
              <Text fontWeight="700">{t('Đã trả phòng')}</Text>
              <Text muted>
                {t('Lưu trú đã kết thúc. Quyền truy cập của khách đã được đóng và phòng được chuyển sang chờ dọn.')}
              </Text>
            </YStack>
          ) : (
            <YStack gap={20}>
              <ProgressSteps
                prominent
                label={t('Tiến trình trả phòng')}
                indicator="number"
                steps={['Kiểm phòng', 'Phí phát sinh', 'Thanh toán'].map((label, index) => ({
                  label: t(label),
                  icon: [Bed, Clipboard, Wallet][index]!,
                  tone: index < step ? 'done' : index === step ? 'current' : 'upcoming',
                  animate: step === 0 && waiting,
                }))}
              />
              <InfoStrip compact>
                {roomCodes ? t('Trả toàn bộ đặt phòng · {0}', roomCodes) : t('Trả toàn bộ đặt phòng')}
              </InfoStrip>
              {checkoutStaffId &&
                workflow &&
                can('communication.message.read') &&
                rooms.map((room) => (
                  <CheckoutChat
                    key={room.id}
                    deps={d}
                    staffId={checkoutStaffId}
                    timeZone={timeZone}
                    canSend={can('communication.message.send')}
                    target={{ bookingId, bookingRoomId: room.id }}
                  />
                ))}
              {step === 0 && (
                <YStack gap={16}>
                  {inspection === 'undecided' ? (
                    <>
                      <OperationsEmptyIllustration kind="rooms" compact />
                      <Text fontSize={20} fontWeight="700">
                        {t('Kiểm phòng (không bắt buộc)')}
                      </Text>
                      <Text muted>
                        {t(
                          'Gửi kiểm phòng để buồng phòng kiểm tra trước khi tính phí, hoặc bỏ qua để sang phần phí và thanh toán.',
                        )}
                      </Text>
                      {pendingRooms && (
                        <Text>{t('Còn phòng chưa nhận. Hoàn tất xử lý các phòng này trước khi trả phòng.')}</Text>
                      )}
                    </>
                  ) : inspected ? (
                    <>
                      <YStack alignItems="center" gap={8}>
                        <SuccessMark compact solid />
                        <Text fontSize={20} fontWeight="700">
                          {t(inspection === 'sent' ? 'Đã kiểm phòng' : 'Đã bỏ qua kiểm phòng')}
                        </Text>
                      </YStack>
                      {can('task.task.read') &&
                        workflow?.inspectionTaskIds.map((taskId) => (
                          <CheckoutInspectionReport
                            key={taskId}
                            deps={d}
                            taskId={taskId}
                            timeZone={timeZone}
                            canReadStaff={can('staff.account.read')}
                          />
                        ))}
                      <InfoStrip compact>
                        {t(
                          inspection === 'sent'
                            ? 'Xem kết quả, rồi chọn có thu thêm phí hay không.'
                            : 'Tiếp tục để chọn có thu thêm phí hay không.',
                        )}
                      </InfoStrip>
                    </>
                  ) : (
                    <>
                      {can('task.task.read') && workflow?.inspectionTaskIds.length ? (
                        workflow.inspectionTaskIds.map((taskId) => (
                          <CheckoutInspectionStatus
                            key={taskId}
                            deps={d}
                            taskId={taskId}
                            timeZone={timeZone}
                            canReadStaff={can('staff.account.read')}
                          />
                        ))
                      ) : (
                        <>
                          <OperationsEmptyIllustration kind="waiting" compact />
                          <Text>{t('Đang chờ kiểm phòng')}</Text>
                        </>
                      )}
                      <Text muted>{t('Bỏ qua sẽ hủy việc kiểm phòng đang chờ và chuyển sang phí phát sinh.')}</Text>
                    </>
                  )}
                </YStack>
              )}
              {step === 1 && (
                <YStack gap={16}>
                  {can('task.task.read') &&
                    workflow?.inspectionTaskIds.map((taskId) => (
                      <CheckoutInspectionReport
                        key={taskId}
                        deps={d}
                        taskId={taskId}
                        timeZone={timeZone}
                        canReadStaff={can('staff.account.read')}
                        onReview={() => setSelected(0)}
                      />
                    ))}
                  <Text fontSize={20} fontWeight="700">
                    {t('Phí phát sinh')}
                  </Text>
                  <FieldGroup name="choice" label={t('Phí phát sinh')}>
                    <ChoicePicker
                      label={t('Phí phát sinh')}
                      value={choice}
                      disabled={busy || !can('billing.folio.adjust')}
                      options={[
                        { value: 'fee', label: t('Có phí phát sinh') },
                        { value: 'none', label: t('Không có phí') },
                      ]}
                      onValueChange={(value) => {
                        setDirty(true);
                        setChoice(value);
                        if (value === 'fee' && !lines.length)
                          setLines([
                            {
                              key: newIdempotencyKey(),
                              description: '',
                              quantity: '1',
                              unitAmount: '',
                              vat: 'HOTEL_RATE',
                            },
                          ]);
                      }}
                    />
                  </FieldGroup>
                  {choice === 'fee' && (
                    <FieldGroup name="lines" label={t('Phí phát sinh')}>
                      <CheckoutExtrasFields
                        lines={lines}
                        disabled={busy}
                        rooms={chargeRooms.map((room) => ({
                          value: room.id,
                          label: room.roomCode ? t('Phòng {0}', room.roomCode) : t('Phòng lưu trú'),
                        }))}
                        onChange={(value) => {
                          setDirty(true);
                          setLines(value);
                        }}
                      />
                    </FieldGroup>
                  )}
                  {choice === 'none' && folio.data && recordedChargeLines(folio.data.charges).length > 0 && (
                    <Text color="$operationsWarningTextThemed">
                      {t('Không thu phí sẽ xóa các phí trả phòng đã ghi. Đơn dịch vụ được giữ nguyên.')}
                    </Text>
                  )}
                  {early && (
                    <YStack gap={8}>
                      <Text fontWeight="600">{t('Điều chỉnh trả sớm')}</Text>
                      <Text color="$operationsWarningTextThemed" fontWeight="600">
                        {t('Giá dự kiến · chưa áp dụng')}
                      </Text>
                      {early.roomTotal != null && (
                        <Text>
                          {t('Tiền phòng hiện tại (trước VAT)')}: {formatMoney(early.roomTotal, intl)}
                        </Text>
                      )}
                      {early.adjustedRoomTotal != null && (
                        <Text>
                          {t('Tiền phòng sau điều chỉnh (trước VAT)')}: {formatMoney(early.adjustedRoomTotal, intl)}
                        </Text>
                      )}
                      <Text muted fontSize={13}>
                        {t('Giá trả sớm áp dụng khi bạn xác nhận. Chỉ thu khoản cuối ở bước Thanh toán.')}
                      </Text>
                      <FieldGroup
                        control={earlyCheckbox}
                        name="earlyConfirmed"
                        label={t('Đồng ý điều chỉnh tiền phòng')}
                      >
                        <XStack gap={8} alignItems="center">
                          <Checkbox
                            ref={earlyCheckbox}
                            id={`${keyId}-early`}
                            aria-invalid={!!form.error('earlyConfirmed')}
                            checked={earlyConfirmed}
                            disabled={busy}
                            onCheckedChange={(value) => setEarlyConfirmed(value === true)}
                          />
                          <Label htmlFor={`${keyId}-early`} cursor={busy ? 'not-allowed' : 'pointer'}>
                            {t('Đồng ý điều chỉnh tiền phòng')}
                          </Label>
                        </XStack>
                      </FieldGroup>
                    </YStack>
                  )}
                  {overdueRooms.map((room) => (
                    <CheckoutOverdue
                      key={room.bookingRoomId}
                      overdue={room.overdue}
                      roomCode={overdueRooms.length > 1 ? room.roomCode : null}
                      waived={lateChoice === 'skip'}
                      timeZone={timeZone}
                    />
                  ))}
                  {late && priced && (
                    <YStack gap={12}>
                      <Text fontWeight="700">{t('Phụ thu trả muộn')}</Text>
                      <CheckoutLateChoice value={lateChoice} disabled={busy} onChange={setLateChoice} />
                    </YStack>
                  )}
                </YStack>
              )}
              {step === 2 && (
                <YStack gap={16}>
                  <Text fontSize={20} fontWeight="700">
                    {t('Tổng hợp chi phí')}
                  </Text>
                  {cashPending ? (
                    <YStack gap={8}>
                      <CheckoutPendingCash deps={d} bookingId={bookingId} timeZone={timeZone} />
                      {onOpenServices &&
                        can('inventory.service_order.read') &&
                        [
                          ...new Set(
                            (cash.data ?? [])
                              .filter(hasPendingCash)
                              .map((order) => order.reservationId ?? reservationId),
                          ),
                        ]
                          .filter((id): id is string => !!id)
                          .map((id) => (
                            <Button key={id} intent="link" alignSelf="flex-start" onPress={() => onOpenServices(id)}>
                              {t(
                                'Xem dịch vụ · {0}',
                                t('Phòng {0}', rooms.find((room) => room.reservationId === id)?.roomCode ?? '—'),
                              )}
                            </Button>
                          ))}
                    </YStack>
                  ) : (
                    reservationId &&
                    renderSettlement?.({
                      stay: { id: reservationId, bookingId },
                      wholeBooking: true,
                      required: !settled,
                      busy,
                      onPending: setPaymentPending,
                      onSettled: () => {
                        void accounts.refetch();
                        void folio.refetch();
                        void checkout.refetch();
                      },
                      onPrinted: () => run({ bookingId, step: 'invoice-printed' }),
                      billHeading: booking.data!.code,
                      billDetails: [
                        { label: t('Khách đại diện'), value: booking.data!.booker.fullName ?? '—' },
                        {
                          label: t('Phòng trong đặt phòng'),
                          value: rooms
                            .map((room) => room.roomCode)
                            .filter(Boolean)
                            .join(', '),
                        },
                        {
                          label: t('Trả phòng dự kiến'),
                          value: formatDateTime(booking.data!.checkOut, intl, timeZone),
                        },
                      ],
                    })
                  )}
                  {settled && (
                    <FieldGroup control={keyCheckbox} name="keyReturned" label={t('Đã nhận lại chìa khóa')}>
                      <XStack gap={8} alignItems="center">
                        <Checkbox
                          ref={keyCheckbox}
                          id={keyId}
                          aria-invalid={!!form.error('keyReturned')}
                          checked={keyReturned || !!workflow?.keyReturnedAt}
                          disabled={busy || !!workflow?.keyReturnedAt}
                          onCheckedChange={(value) => {
                            setKeyReturned(value === true);
                            if (value === true) checkOutProcess.keyReturned();
                          }}
                        />
                        <Label htmlFor={keyId} cursor={busy || workflow?.keyReturnedAt ? 'not-allowed' : 'pointer'}>
                          {t('Đã nhận lại chìa khóa')}
                        </Label>
                      </XStack>
                    </FieldGroup>
                  )}
                </YStack>
              )}
            </YStack>
          )}
          {error && <ToastNotice eventKey={error}>{message(requestError(error))}</ToastNotice>}
        </DesktopOverlay>
      </Form>
      {leaving && (
        <DesktopOverlay
          showClose
          title={t('Bỏ thông tin chưa lưu và đóng?')}
          onClose={() => setLeaving(false)}
          footer={
            <>
              <Button intent="outline" onPress={() => setLeaving(false)}>
                {t('Tiếp tục chỉnh sửa')}
              </Button>
              <Button intent="danger" onPress={onClose}>
                {t('Bỏ bản nháp')}
              </Button>
            </>
          }
        >
          <Text>{t('Các bước đã xác nhận vẫn được lưu. Bạn có thể tiếp tục trả phòng từ bảng Kanban.')}</Text>
        </DesktopOverlay>
      )}
      {confirmCancel && (
        <CancelCheckoutDialog
          busy={busy}
          error={mutation.error}
          onBack={() => setConfirmCancel(false)}
          onConfirm={() =>
            void run({ bookingId, step: 'cancel' }, () => {
              setConfirmCancel(false);
              onClose();
            })
          }
        >
          {t('Lưu trú vẫn tiếp tục sau khi hủy yêu cầu trả phòng.')}
        </CancelCheckoutDialog>
      )}
    </>
  );
}
