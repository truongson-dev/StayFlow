import { useEffect, useLayoutEffect, useId, useMemo, useState, useRef, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  ChoicePicker,
  Wallet,
  SuccessMark,
  Bed,
  Clipboard,
  Calendar,
  Checkbox,
  Field,
  FieldGroup,
  Form,
  Input,
  Label,
  Text,
  ToastNotice,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose, InfoStrip } from '@di/ui/desktop.web';
import {
  earlyDepartureAsked,
  lateSurchargeAsked,
  parseChargeLines,
  type ChargeLineDraft,
} from '@repo/entities/booking';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import { ProgressSteps } from '@di/ui/progress-steps.web';
import { folioAccountOf, reservationFolioQueryOptions } from '@repo/entities/folio';
import {
  reservationCheckoutPreviewQueryOptions,
  type ManagedReservation,
  type ReservationCheckout,
} from '@repo/entities/reservation';
import {
  cancelReservationCheckoutMutationOptions,
  checkoutReservationFieldErrors,
  checkoutReservationFieldOrder,
  checkoutReservationInputSchema,
  checkoutReservationMutationOptions,
  reservationCheckoutExtrasDraft,
  reservationCheckoutInspectionMutationOptions,
  reservationCheckoutInvoicePrintedMutationOptions,
} from '@repo/features/checkout-reservation';
import { createCheckOutProcess } from '@repo/features/check-out-process';
import { apiErrorCode } from '@repo/shared/api';
import { formatMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError, newIdempotencyKey } from '@/shared/lib';
import type { ReservationActionDialogProps } from '../model/types';
import { CheckoutPendingCash } from './checkout-pending-cash';
import { CheckoutInspectionReport } from './checkout-inspection-report';
import { CheckoutInspectionStatus } from './checkout-inspection-status';
import { CheckoutExtrasFields } from './checkout-extras-fields';
import { CheckoutOverdue } from './checkout-overdue';
import { CheckoutLateChoice, type LateChoice } from './checkout-late-choice';
import { CheckoutChat } from './checkout-chat';
import { CancelCheckoutDialog, CheckoutActionsMenu } from './checkout-actions';

export function CheckoutReservationDialog(props: ReservationActionDialogProps & { stay: ManagedReservation }) {
  const { stay, deps, timeZone, can, onClose, onChanged, renderSettlement, onOpenServices, processSteps } = props;
  const { t, message, intl } = useConsoleText();
  const keyId = useId();
  const [selectedStep, setSelectedStep] = useState<0 | 1 | 2 | null>(null);
  const [policyError, setPolicyError] = useState<unknown>(null);
  const [moneyPending, setMoneyPending] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cancel = useMutation(cancelReservationCheckoutMutationOptions(deps));
  const inspectionMutation = useMutation(reservationCheckoutInspectionMutationOptions(deps));
  const mutation = useMutation(checkoutReservationMutationOptions(deps));
  const invoicePrinted = useMutation(reservationCheckoutInvoicePrintedMutationOptions(deps));
  const [result, setResult] = useState<ReservationCheckout | null>(null);
  const [keyReturned, setKeyReturned] = useState(false);
  const [earlyConfirmed, setEarlyConfirmed] = useState(false);
  const [lateChoice, setLateChoice] = useState<LateChoice>('');
  const [lines, setLines] = useState<ChargeLineDraft[]>([]);
  const [reviewChoice, setReviewChoice] = useState<'' | 'fee' | 'none'>('');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewVersion, setReviewVersion] = useState<number | null>(null);
  const pending = mutation.isPending || cancel.isPending || inspectionMutation.isPending || moneyPending;
  const completedLocally = result?.state === 'CHECKED_OUT' || stay.status === 'CHECKED_OUT';
  const moneyVisible = can('billing.folio.read');
  const captured = useQuery({
    ...reservationFolioQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, stay.id),
    enabled: moneyVisible && !completedLocally,
  });
  const progress = useQuery({
    ...reservationCheckoutPreviewQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, stay.id),
    enabled: !completedLocally,
    refetchInterval: completedLocally ? false : 5000,
  });
  const preview = progress.isError ? undefined : progress.data;
  // A stay's checkout extras land on the account carrying its services.
  const capturedExtras =
    captured.data && (folioAccountOf(captured.data, stay.id, 'SERVICE')?.folio ?? captured.data.folios[0]?.folio);
  const complete = completedLocally || preview?.state === 'CHECKED_OUT';
  const milestones = preview?.state !== 'NOT_STARTED' ? preview : undefined;
  const state = preview?.state ?? result?.state;
  const policyNeedsReview =
    (preview?.policyCode === 'BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED' && !earlyConfirmed) ||
    (preview?.policyCode === 'BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED' && !lateChoice);
  const step =
    selectedStep ??
    (!policyNeedsReview && state && ['PAYMENT_REQUIRED', 'REFUND_REQUIRED', 'KEY_RETURN_REQUIRED'].includes(state)
      ? 2
      : 0);
  const reviewing = step === 1;
  // The dialog reports what it shows, never what the desk saved: the saved facts reach the process log from the server.
  const checkOutProcess = useMemo(
    () => createCheckOutProcess({ accommodationId: deps.accommodationId, port: processSteps }),
    [processSteps, deps.accommodationId],
  );
  const reporting = !!preview && !complete && can('booking.stay.check_out');
  const opened = useRef(false);
  useEffect(() => {
    if (!reporting) return;
    if (!opened.current) {
      opened.current = true;
      // The last room of its booking still in house settles the whole account, which the desk opens as the booking.
      checkOutProcess.opened([stay.id], preview?.mustSettle ? 'reception' : 'room');
    }
    checkOutProcess.stepShown((['inspection', 'charges', 'payment'] as const)[step]);
  }, [checkOutProcess, reporting, stay.id, preview?.mustSettle, step]);
  const draftCharges = parseChargeLines(lines);
  const draftTotal =
    reviewChoice === 'none' ? 0 : draftCharges?.reduce((total, line) => total + line.quantity * line.unitAmount, 0);
  const early =
    earlyDepartureAsked(policyError) ??
    (!earlyConfirmed && preview?.policyCode === 'BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED'
      ? {
          roomTotal: typeof preview.policyParams.roomTotal === 'number' ? preview.policyParams.roomTotal : null,
          adjustedRoomTotal:
            typeof preview.policyParams.adjustedRoomTotal === 'number' ? preview.policyParams.adjustedRoomTotal : null,
        }
      : null);
  const late =
    lateSurchargeAsked(policyError) ??
    (preview?.policyCode === 'BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED'
      ? { amount: typeof preview.policyParams.amount === 'number' ? preview.policyParams.amount : null }
      : null);
  // Preview quotes the current fee again; the desk's submitted choice still permits settlement.
  const policyUnconfirmed = !!early || (!!late && !lateChoice);
  const reviewReady =
    !reviewing ||
    (can('billing.folio.adjust') &&
      !!reviewChoice &&
      (reviewChoice === 'none' || (parseChargeLines(lines)?.length ?? 0) > 0));
  const input = {
    reservationId: stay.id,
    keyReturned: false,
    ...(earlyConfirmed ? { confirmEarlyDeparture: true } : {}),
    ...(lateChoice || (late && !moneyVisible) ? { applyLateSurcharge: !moneyVisible || lateChoice === 'apply' } : {}),
    ...(reviewing && reviewChoice
      ? {
          extras: reviewChoice === 'none' ? [] : (parseChargeLines(lines) ?? []),
          reviewNote:
            reviewNote.trim() ||
            t(reviewChoice === 'none' ? 'Không có phí phát sinh' : 'Lễ tân xác nhận phí phát sinh'),
          expectedReviewVersion: reviewVersion ?? preview?.reviewVersion ?? 0,
        }
      : {}),
  };
  const blockedOrders = ['BOOKING_CHECKOUT_OPEN_ROOM_ORDERS', 'BOOKING_CHECKOUT_CASH_PENDING'].includes(
    apiErrorCode(mutation.error) ?? '',
  );
  const submit = (final = false) => {
    if (mutation.isPending || cancel.isPending || (final && (!ready || !keyReturned))) return;
    if (late && !moneyVisible) setLateChoice('apply');
    mutation.mutate(
      {
        ...input,
        ...(early ? { confirmEarlyDeparture: true } : {}),
        keyReturned: final && keyReturned,
      },
      {
        onSuccess: (next) => {
          if (early) setEarlyConfirmed(true);
          setResult(next);
          setPolicyError(null);
          if (next.state !== 'INSPECTION_PENDING' && next.state !== 'REVIEW_REQUIRED') {
            setSelectedStep(2);
            setReviewChoice('');
            setReviewNote('');
            setReviewVersion(null);
          }
          void progress.refetch();
          onChanged?.(stay.id);
        },
        onError: (error) => {
          setPolicyError(error);
          if (earlyDepartureAsked(error) || lateSurchargeAsked(error)) {
            if (step === 2) editExtras();
            void progress.refetch();
          }
        },
      },
    );
  };
  // The desk decides about the inspection: nothing chosen yet (NOT_STARTED), rooms sent and awaited, or done/skipped.
  const waiting = state === 'INSPECTION_PENDING';
  const inspectionDone = !!state && !['NOT_STARTED', 'INSPECTION_PENDING'].includes(state);
  const undecided = !!preview && !waiting && !inspectionDone;
  const settlementRequired =
    !mutation.isError &&
    !reviewing &&
    !policyUnconfirmed &&
    (state === 'PAYMENT_REQUIRED' || state === 'REFUND_REQUIRED');
  const ready =
    !progress.isError && !reviewing && state === 'KEY_RETURN_REQUIRED' && !policyUnconfirmed && !mutation.isError;
  // The inspection step asks nothing; the fee step asks for a decision (and its lines), the payment step for the key.
  const adjusting = reviewing && can('billing.folio.adjust');
  const problems = checkoutReservationFieldErrors({
    error: checkoutReservationInputSchema.safeParse(input).error,
    asking: step > 0,
    feeUndecided: adjusting && !reviewChoice,
    linesInvalid: adjusting && reviewChoice === 'fee' && !reviewReady,
    lateUndecided: !!late && moneyVisible && !lateChoice,
    keyMissing: ready && !keyReturned,
  });
  const keyCheckbox = useRef<ComponentRef<typeof Checkbox>>(null);
  const form = useForm({
    errors: translateFieldErrors(problems, message),
    order: checkoutReservationFieldOrder,
    busy: pending,
  });
  // A press only speaks for the step it was made on: the next step paints clean and shows its errors after its own press.
  const resetForm = form.reset;
  useLayoutEffect(() => resetForm(), [step, resetForm]);
  // Sending the room starts the checkout and waits for housekeeping; skipping it goes on to the fees.
  const chooseInspection = (choice: 'requested' | 'skipped') =>
    inspectionMutation.mutate(
      { reservationId: stay.id, choice },
      {
        onSuccess: (next) => {
          setResult(next);
          setPolicyError(null);
          if (choice === 'skipped') setSelectedStep(1);
          void progress.refetch();
          onChanged?.(stay.id);
        },
      },
    );
  const blocked = !can('booking.stay.check_out')
    ? t('Bạn không có quyền thực hiện thao tác này.')
    : step > 0 && stay.status !== 'IN_HOUSE'
      ? t('Lượt lưu trú không còn đang ở. Vui lòng làm mới.')
      : null;
  // Loading states and a missing fee permission (explained in the body) stay locks.
  const locked =
    step === 0
      ? !preview || progress.isError
      : !preview || progress.isError || (reviewing && !can('billing.folio.adjust'));
  const actionLabel =
    step === 0
      ? inspectionDone
        ? 'Tiếp tục'
        : 'Bỏ qua'
      : step === 1
        ? early || late
          ? 'Xác nhận chi phí trả phòng'
          : reviewChoice === 'none'
            ? 'Xác nhận và tiếp tục'
            : 'Lưu phí và tiếp tục'
        : ready
          ? 'Hoàn tất'
          : 'Xác nhận chi phí trả phòng';
  const guest = stay.occupants.find((person) => person.isPrimary)?.fullName ?? stay.roomTypeName;
  const editExtras = () => {
    if (!capturedExtras || captured.isError) return;
    const saved = reservationCheckoutExtrasDraft(capturedExtras, stay.id);
    setLines(saved);
    setReviewChoice(saved.length ? 'fee' : 'none');
    setReviewNote(preview?.reviewNote ?? '');
    setReviewVersion(preview?.reviewVersion ?? 0);
    setSelectedStep(1);
  };
  const advance = () => {
    if (step === 0) {
      if (!inspectionDone) chooseInspection('skipped');
      else if (preview?.reviewedAt) editExtras();
      else setSelectedStep(1);
      return;
    }
    submit(step === 2 && ready);
  };
  const goBack = () => {
    if (step === 2) editExtras();
    else setSelectedStep(0);
  };
  return (
    <>
      <Form form={form} onSubmit={advance}>
        <DesktopOverlay
          mode="dialog"
          workflow
          showClose
          title={t(complete ? 'Đã trả phòng · {0}' : 'Trả phòng · {0}', stay.roomCode)}
          subtitle={`${guest} · ${stay.code}`}
          headerActions={
            !complete &&
            (state !== 'NOT_STARTED' || preview?.triggerSource) &&
            (result || progress.data) &&
            !pending ? (
              <CheckoutActionsMenu onCancel={() => setConfirmCancel(true)} />
            ) : undefined
          }
          onClose={onClose}
          closeDisabled={pending}
          isDirty={!complete && !!reviewChoice}
          contentGap={24}
          footer={
            <>
              {(complete || step === 0) && (
                <DesktopOverlayClose intent="outline" disabled={pending} onPress={onClose}>
                  {t(complete ? 'Đóng' : 'Để sau')}
                </DesktopOverlayClose>
              )}
              {!complete && step === 0 && undecided && (
                <Button
                  intent="outline"
                  disabled={pending || !!blocked || locked}
                  onPress={() => chooseInspection('requested')}
                >
                  {t('Gửi kiểm phòng')}
                </Button>
              )}
              {!complete && step > 0 && (
                <Button intent="outline" disabled={pending || (step === 2 && !captured.data)} onPress={goBack}>
                  {t('Quay lại')}
                </Button>
              )}
            </>
          }
          primaryAction={
            !complete &&
            (step !== 2 || !settlementRequired) && (
              <Form.Submit component={Button} blocked={blocked} disabled={locked} busyLabel={t('Đang xử lý…')}>
                {t(actionLabel)}
              </Form.Submit>
            )
          }
        >
          {complete ? (
            <YStack gap={16} alignItems="center" paddingVertical={24}>
              <SuccessMark />
              <Text fontSize={20} fontWeight="700">
                {t('Trả phòng thành công')}
              </Text>
              <Text muted textAlign="center">
                {t('Lưu trú đã kết thúc. Quyền truy cập của khách đã được đóng và phòng được chuyển sang chờ dọn.')}
              </Text>
            </YStack>
          ) : (
            <YStack gap={24}>
              <ProgressSteps
                indicator="number"
                label={t('Tiến trình trả phòng')}
                steps={[
                  { label: t('Kiểm phòng'), icon: Bed },
                  { label: t('Phí phát sinh'), icon: Clipboard },
                  { label: t('Thanh toán'), icon: Wallet },
                ].map((item, index) => ({
                  ...item,
                  tone: index < step ? 'done' : index === step ? 'current' : 'upcoming',
                  animate: step === 0 && waiting,
                }))}
              />
              {props.checkoutStaffId && milestones && !complete && can('communication.message.read') && (
                <CheckoutChat
                  deps={deps}
                  staffId={props.checkoutStaffId}
                  timeZone={timeZone}
                  canSend={can('communication.message.send')}
                  target={{ reservationId: stay.id }}
                />
              )}
              {step === 0 && (
                <YStack gap={20}>
                  {undecided && (
                    <XStack gap={12} padding={12} borderRadius={8} backgroundColor="$subtle" alignItems="center">
                      <YStack width={96} flexShrink={0} aria-hidden>
                        <OperationsEmptyIllustration kind="rooms" compact />
                      </YStack>
                      <YStack gap={5} flex={1} minWidth={0}>
                        <XStack gap={8} alignItems="center" flexWrap="wrap">
                          <Text fontWeight="700">{t('Phòng {0}', stay.roomCode)}</Text>
                          <Text fontSize={11} color="$actionTextThemed">
                            {t('Đang ở')}
                          </Text>
                        </XStack>
                        <Text fontSize={12}>{stay.roomTypeName}</Text>
                        <Text muted fontSize={12}>
                          {t('Trả phòng dự kiến: {0}', formatDateTime(stay.checkOut, intl, timeZone))}
                        </Text>
                        {preview?.triggerSource === 'GUEST' && (
                          <XStack gap={5} alignItems="center">
                            <Calendar size={13} color="$actionTextThemed" />
                            <Text muted fontSize={11}>
                              {t('Yêu cầu từ khách · PWA')}
                            </Text>
                          </XStack>
                        )}
                      </YStack>
                    </XStack>
                  )}
                  {inspectionDone ? (
                    <YStack gap={16}>
                      <YStack gap={8} alignItems="center">
                        <SuccessMark compact solid />
                        <Text fontSize={20} fontWeight="700">
                          {t(milestones?.inspectionRequired === false ? 'Đã bỏ qua kiểm phòng' : 'Đã kiểm phòng')}
                        </Text>
                      </YStack>
                      {preview?.inspectionTaskId && can('task.task.read') ? (
                        <CheckoutInspectionReport
                          deps={deps}
                          taskId={preview.inspectionTaskId}
                          timeZone={timeZone}
                          canReadStaff={can('staff.account.read')}
                        />
                      ) : preview?.inspectionTaskId ? (
                        <Text muted>{t('Bạn chưa có quyền xem kết quả công việc kiểm phòng.')}</Text>
                      ) : null}
                      <InfoStrip compact>
                        {t(
                          milestones?.inspectionRequired === false
                            ? 'Tiếp tục để chọn có thu thêm phí hay không.'
                            : 'Xem kết quả, rồi chọn có thu thêm phí hay không.',
                        )}
                      </InfoStrip>
                    </YStack>
                  ) : waiting ? (
                    <YStack gap={16}>
                      {preview?.inspectionTaskId && can('task.task.read') ? (
                        <CheckoutInspectionStatus
                          deps={deps}
                          taskId={preview.inspectionTaskId}
                          timeZone={timeZone}
                          canReadStaff={can('staff.account.read')}
                        />
                      ) : (
                        <YStack alignItems="center" gap={12}>
                          <OperationsEmptyIllustration kind="waiting" compact />
                          <Text fontSize={20} fontWeight="700">
                            {t('Đang chờ kiểm phòng')}
                          </Text>
                          <Text muted>{t('Kết quả sẽ tự cập nhật tại đây.')}</Text>
                        </YStack>
                      )}
                      <Text muted>{t('Bỏ qua sẽ hủy việc kiểm phòng đang chờ và chuyển sang phí phát sinh.')}</Text>
                    </YStack>
                  ) : (
                    <YStack gap={8}>
                      <Text fontSize={20} fontWeight="700">
                        {t('Kiểm phòng (không bắt buộc)')}
                      </Text>
                      <Text muted fontSize={14}>
                        {t(
                          'Gửi kiểm phòng để buồng phòng kiểm tra trước khi tính phí, hoặc bỏ qua để sang phần phí và thanh toán.',
                        )}
                      </Text>
                    </YStack>
                  )}
                </YStack>
              )}
              {step === 1 && (
                <YStack gap={18}>
                  {preview?.inspectionTaskId && can('task.task.read') && (
                    <CheckoutInspectionReport
                      deps={deps}
                      taskId={preview.inspectionTaskId}
                      timeZone={timeZone}
                      canReadStaff={can('staff.account.read')}
                      onReview={() => setSelectedStep(0)}
                    />
                  )}
                  <Text fontSize={20} fontWeight="700">
                    {t('Phí phát sinh')}
                  </Text>
                  {can('billing.folio.adjust') ? (
                    <>
                      <FieldGroup name="reviewChoice" label={t('Phí phát sinh')}>
                        <ChoicePicker
                          label={t('Phí phát sinh')}
                          value={reviewChoice}
                          disabled={pending}
                          options={[
                            { value: 'fee', label: t('Có phí phát sinh') },
                            { value: 'none', label: t('Không có phí') },
                          ]}
                          onValueChange={(value) => {
                            setReviewChoice(value);
                            setReviewVersion((current) => current ?? preview?.reviewVersion ?? 0);
                            if (value === 'fee' && !lines.length) {
                              const saved = capturedExtras
                                ? reservationCheckoutExtrasDraft(capturedExtras, stay.id)
                                : [];
                              setLines(
                                saved.length
                                  ? saved
                                  : [
                                      {
                                        key: newIdempotencyKey(),
                                        description: '',
                                        quantity: '1',
                                        unitAmount: '',
                                        vat: 'HOTEL_RATE',
                                      },
                                    ],
                              );
                            }
                          }}
                        />
                      </FieldGroup>
                      {reviewChoice === 'none' &&
                        capturedExtras &&
                        reservationCheckoutExtrasDraft(capturedExtras, stay.id).length > 0 && (
                          <Text color="$operationsWarningTextThemed" fontSize={13}>
                            {t('Không thu phí sẽ xóa các phí trả phòng đã ghi. Đơn dịch vụ được giữ nguyên.')}
                          </Text>
                        )}
                      {reviewChoice === 'fee' && (
                        <FieldGroup name="lines" label={t('Phí phát sinh')}>
                          <CheckoutExtrasFields lines={lines} disabled={pending} onChange={setLines} />
                        </FieldGroup>
                      )}
                      {reviewChoice && (
                        <Field label={t('Ghi chú (tùy chọn)')} name="reviewNote">
                          {({ id, describedBy, invalid }) => (
                            <Input
                              id={id}
                              aria-describedby={describedBy}
                              aria-invalid={invalid}
                              value={reviewNote}
                              maxLength={500}
                              disabled={pending}
                              onChangeText={setReviewNote}
                            />
                          )}
                        </Field>
                      )}
                    </>
                  ) : (
                    <Text muted>{t('Cần người có quyền điều chỉnh tài khoản xác nhận phí kiểm phòng.')}</Text>
                  )}
                  {reviewChoice && (
                    <YStack gap={8} borderTopWidth={1} borderColor="$borderColor" paddingTop={12}>
                      <XStack gap={12} justifyContent="space-between" alignItems="center">
                        <Text fontSize={13} fontWeight="600">
                          {t('Tổng phí thêm · chưa VAT')}
                        </Text>
                        <Text fontSize={18} fontWeight="700" color="$actionTextThemed">
                          {draftTotal !== undefined && Number.isSafeInteger(draftTotal)
                            ? formatMoney(draftTotal, intl)
                            : '—'}
                        </Text>
                      </XStack>
                    </YStack>
                  )}
                  {early && (
                    <YStack gap={12}>
                      <Text fontWeight="700">{t('Điều chỉnh trả sớm')}</Text>
                      <Text color="$operationsWarningTextThemed" fontWeight="600">
                        {t('Giá dự kiến · chưa áp dụng')}
                      </Text>
                      <Text muted fontSize={13}>
                        {t('Trả phòng dự kiến: {0}', formatDateTime(stay.checkOut, intl, timeZone))}
                      </Text>
                      {moneyVisible && early.adjustedRoomTotal != null && (
                        <YStack gap={12} padding={12} borderRadius={8} backgroundColor="$subtle">
                          {early.roomTotal != null && (
                            <XStack gap={12} justifyContent="space-between" flexWrap="wrap">
                              <Text fontSize={13}>{t('Tiền phòng hiện tại (trước VAT)')}</Text>
                              <Text>{formatMoney(early.roomTotal, intl)}</Text>
                            </XStack>
                          )}
                          <XStack gap={12} justifyContent="space-between" flexWrap="wrap">
                            <Text fontSize={13}>{t('Tiền phòng sau điều chỉnh (trước VAT)')}</Text>
                            <Text fontWeight="700">{formatMoney(early.adjustedRoomTotal, intl)}</Text>
                          </XStack>
                        </YStack>
                      )}
                      <Text muted fontSize={13}>
                        {t(
                          'Bấm “Xác nhận chi phí trả phòng” để áp dụng giá này, rồi thu khoản cuối ở bước Thanh toán.',
                        )}
                      </Text>
                    </YStack>
                  )}
                  {preview?.overdue && (
                    <CheckoutOverdue overdue={preview.overdue} waived={lateChoice === 'skip'} timeZone={timeZone} />
                  )}
                  {late && (
                    <YStack gap={12}>
                      <Text fontWeight="700">{t('Phụ thu trả muộn')}</Text>
                      {moneyVisible && late.amount !== null && !preview?.overdue && (
                        <Text>{t('Phụ thu trả muộn: {0}', formatMoney(late.amount, intl))}</Text>
                      )}
                      {moneyVisible ? (
                        <CheckoutLateChoice value={lateChoice} disabled={pending} onChange={setLateChoice} />
                      ) : (
                        <Text muted>{t('Phụ thu sẽ được tính theo chính sách khách sạn.')}</Text>
                      )}
                    </YStack>
                  )}
                </YStack>
              )}
              {step === 2 && (
                <YStack gap={18}>
                  <Text fontSize={20} fontWeight="700">
                    {t('Tổng hợp chi phí')}
                  </Text>
                  {preview?.reviewedAt && !policyUnconfirmed && (
                    <Text muted fontSize={13}>
                      {t('Chi phí trả phòng đã xác nhận.')}
                    </Text>
                  )}
                  <YStack gap={12}>
                    {!policyUnconfirmed &&
                      preview &&
                      !reviewing &&
                      !['NOT_STARTED', 'INSPECTION_PENDING'].includes(preview.state) &&
                      renderSettlement?.({
                        stay,
                        folioId: preview.folioId,
                        required: settlementRequired,
                        busy: pending,
                        billHeading: `${t('Phòng {0}', stay.roomCode)} · ${guest} · ${stay.code}`,
                        billDetails: [
                          { label: t('Khách đại diện'), value: guest },
                          { label: t('Mã lưu trú'), value: stay.code },
                          { label: t('Phòng đang trả'), value: stay.roomCode },
                          { label: t('Hạng phòng'), value: stay.roomTypeName },
                          { label: t('Nhận phòng'), value: formatDateTime(stay.checkIn, intl, timeZone) },
                          { label: t('Trả phòng dự kiến'), value: formatDateTime(stay.checkOut, intl, timeZone) },
                        ],
                        onPending: setMoneyPending,
                        onPrinted: () => invoicePrinted.mutate({ reservationId: stay.id }),
                        onSettled: () => {
                          void progress.refetch();
                          onChanged?.(stay.id);
                        },
                      })}
                    {captured.isError && (
                      <ToastNotice eventKey={captured.error}>{message(requestError(captured.error))}</ToastNotice>
                    )}
                  </YStack>
                  {ready && (
                    <YStack gap={12} paddingTop={20} borderTopWidth={1} borderColor="$borderColor">
                      <Text muted fontSize={13}>
                        {t('Nhận lại chìa khóa để hoàn tất trả phòng.')}
                      </Text>
                      <FieldGroup control={keyCheckbox} name="keyReturned" label={t('Đã nhận lại chìa khóa')}>
                        <XStack gap={10} alignItems="center">
                          <Checkbox
                            ref={keyCheckbox}
                            id={keyId}
                            aria-invalid={!!form.error('keyReturned')}
                            aria-label={t('Đã nhận lại chìa khóa')}
                            checked={keyReturned}
                            disabled={pending || !ready}
                            onCheckedChange={(value) => {
                              setKeyReturned(value === true);
                              if (value === true) checkOutProcess.keyReturned();
                            }}
                          />
                          <Label htmlFor={keyId} fontSize={14} cursor={pending || !ready ? 'not-allowed' : 'pointer'}>
                            {t('Đã nhận lại chìa khóa')}
                          </Label>
                        </XStack>
                      </FieldGroup>
                      <Text muted fontSize={13}>
                        {t('Sau xác nhận, lưu trú kết thúc và phòng chuyển sang chờ dọn.')}
                      </Text>
                    </YStack>
                  )}
                </YStack>
              )}
              {progress.isError && (
                <ToastNotice
                  eventKey={progress.error}
                  action={{ label: t('Thử lại'), onPress: () => void progress.refetch() }}
                >
                  {message(requestError(progress.error))}
                </ToastNotice>
              )}
            </YStack>
          )}
          {mutation.isError && !early && !late && (
            <ToastNotice eventKey={mutation.error}>{message(requestError(mutation.error))}</ToastNotice>
          )}
          {inspectionMutation.isError && (
            <ToastNotice eventKey={inspectionMutation.error}>
              {message(requestError(inspectionMutation.error))}
            </ToastNotice>
          )}
          {apiErrorCode(mutation.error) === 'BOOKING_CHECKOUT_CASH_PENDING' && can('inventory.service_order.read') && (
            <CheckoutPendingCash deps={deps} bookingId={stay.bookingId} reservationId={stay.id} timeZone={timeZone} />
          )}
          {blockedOrders && onOpenServices && can('inventory.service_order.read') && (
            <Button
              intent="link"
              alignSelf="flex-start"
              disabled={pending}
              onPress={() => {
                onClose();
                onOpenServices(stay.id);
              }}
            >
              {t('Mở đơn dịch vụ')}
            </Button>
          )}
        </DesktopOverlay>
      </Form>
      {confirmCancel && (
        <CancelCheckoutDialog
          busy={pending}
          error={cancel.error}
          onBack={() => setConfirmCancel(false)}
          onConfirm={() =>
            cancel.mutate(
              { reservationId: stay.id },
              {
                onSuccess: () => {
                  onChanged?.(stay.id);
                  onClose();
                },
              },
            )
          }
        >
          {t(
            'Lưu trú tiếp tục hoạt động. Các khoản tiền thực thu và đơn dịch vụ được giữ nguyên; hệ thống kiểm tra lại các phí trả phòng đã ghi.',
          )}
        </CancelCheckoutDialog>
      )}
    </>
  );
}
