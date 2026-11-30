import { useState, useRef, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ContentDialog } from '@di/ui/option-dialog.web';
import {
  ToastNotice,
  Button,
  ChoicePicker,
  FieldGroup,
  Form,
  Input,
  Label,
  MoneyInput,
  Text,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import {
  cashDenominations,
  cashShiftAttention,
  countedTotal,
  currentCashShiftQueryOptions,
  type CashShift,
  type CloseMethod,
} from '@repo/entities/cash-shift';
import {
  closeCashShiftMutationOptions,
  closeShiftProblem,
  closeTally,
  countStarted,
  parseDenominations,
  type CloseTally,
  type DenominationDrafts,
} from '@repo/features/close-cash-shift';
import {
  openCashShiftFieldErrors,
  openCashShiftFieldOrder,
  openCashShiftMutationOptions,
  type OpenCashShiftDependencies,
} from '@repo/features/open-cash-shift';
import { apiErrorCode } from '@repo/shared/api';
import { parseMoney, translateFieldErrors } from '@repo/shared/lib';
import {
  formatBusinessDate,
  formatUiMoney,
  getUiDateLocale,
  translateMessage,
  translateUi,
  useNavigationState,
  useUiLanguage,
  type NavigationReporter,
} from '@/shared/lib';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';

interface Props {
  dependencies: OpenCashShiftDependencies;
  canOpen: boolean;
  canClose: boolean;
  onNavigationState?: NavigationReporter;
}

const closeProblemText = {
  uncounted: 'Nhập số tờ từng mệnh giá trước khi đóng ca.',
  count: 'Số tờ mỗi mệnh giá phải là số nguyên.',
  'handover-method': 'Ca giao ca phải đóng bằng kiểm đếm.',
  note: 'Cần ghi chú khi có chênh lệch hoặc khi giao ca.',
} as const;

/** A close problem read under the field it belongs to, once the cashier has pressed Đóng ca. */
function FieldProblem({ id, text }: { id: string; text: string }) {
  return (
    <Text id={id} role="alert" fontSize={12} lineHeight={16} color="$operationsDangerTextThemed">
      {text}
    </Text>
  );
}

function Row({ label, value, alert, muted }: { label: string; value: string; alert?: boolean; muted?: boolean }) {
  return (
    <XStack gap={8} flexWrap="wrap" justifyContent="space-between">
      <Text fontSize={13} color={alert ? '$operationsDangerTextThemed' : '$operationsTextMutedThemed'}>
        {label}
      </Text>
      <Text
        fontSize={13}
        fontWeight={alert ? '700' : '600'}
        color={alert ? '$operationsDangerTextThemed' : muted ? '$operationsTextMutedThemed' : undefined}
      >
        {value}
      </Text>
    </XStack>
  );
}

/**
 * The last look before a shift closes for good: the expected cash, what the drawer is closed on and their difference,
 * a shortage or an excess standing out (OPERA cashier closure shows the same balance before it is confirmed).
 */
function CloseConfirmDialog({
  shift,
  tally,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  shift: CashShift;
  tally: CloseTally;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const off = tally.variance !== 0;
  return (
    <ContentDialog
      title={translateUi('Xác nhận đóng ca')}
      closeLabel={translateUi('Quay lại')}
      closePlacement="header"
      fixedHeader
      footer={
        <YStack gap={8}>
          <Button disabled={pending} onPress={onConfirm}>
            {pending ? translateUi('Đang đóng ca…') : translateUi('Xác nhận đóng ca')}
          </Button>
          <Button intent="outline" disabled={pending} onPress={onCancel}>
            {translateUi('Quay lại')}
          </Button>
        </YStack>
      }
      onClose={() => {
        if (!pending) onCancel();
      }}
    >
      <Text fontSize={13}>
        {translateUi('Ca {0} · ngày {1}', shift.sequence, formatBusinessDate(shift.businessDate))}
      </Text>
      <YStack gap={4} padding={12} borderWidth={1} borderRadius={8} borderColor="$operationsCardBorderThemed">
        <Row label={translateUi('Tiền mặt dự kiến')} value={formatUiMoney(tally.expected)} />
        <Row label={translateUi('Tiền đếm được')} value={formatUiMoney(tally.counted)} />
        <Row label={translateUi('Chênh lệch')} value={formatUiMoney(tally.variance)} alert={off} />
      </YStack>
      {off && (
        <Text fontSize={13} fontWeight="600" color="$operationsDangerTextThemed">
          {tally.variance < 0
            ? translateUi('Thiếu {0} so với tiền mặt dự kiến.', formatUiMoney(-tally.variance))
            : translateUi('Thừa {0} so với tiền mặt dự kiến.', formatUiMoney(tally.variance))}
        </Text>
      )}
      <Text fontSize={12} color="$operationsTextMutedThemed">
        {translateUi('Ca đã đóng không mở lại được.')}
      </Text>
      <OperationError error={error} />
    </ContentDialog>
  );
}

function ShiftSummary({ shift }: { shift: CashShift }) {
  return (
    <YStack gap={4} padding={12} borderWidth={1} borderRadius={8} borderColor="$operationsCardBorderThemed">
      <Text fontSize={14} fontWeight="700">
        {translateUi('Ca {0} · ngày {1}', shift.sequence, formatBusinessDate(shift.businessDate))}
      </Text>
      <Row label={translateUi('Tiền đầu ca')} value={formatUiMoney(shift.openingCash)} />
      <Row label={translateUi('Thu tiền mặt')} value={formatUiMoney(shift.cashIn)} />
      <Row label={translateUi('Chi tiền mặt')} value={formatUiMoney(shift.cashOut)} />
      <Row label={translateUi('Tiền mặt dự kiến')} value={formatUiMoney(shift.expectedCash)} />
      {shift.countedCash !== null && (
        <Row label={translateUi('Tiền đếm được')} value={formatUiMoney(shift.countedCash)} />
      )}
      {shift.variance !== null && <Row label={translateUi('Chênh lệch')} value={formatUiMoney(shift.variance)} />}
    </YStack>
  );
}

/**
 * The cashier shift the hotel's cash policy asks for: open one with the float in the drawer, and close it by counting
 * banknotes (or by the system figure when the policy allows it).
 */
export function CashShiftPage({ dependencies: d, canOpen, canClose, onNavigationState }: Props) {
  useUiLanguage();
  const current = useQuery(currentCashShiftQueryOptions(d.client, d.sessionScope, d.accommodationId));
  const open = useMutation(openCashShiftMutationOptions(d));
  const close = useMutation(closeCashShiftMutationOptions(d));
  const [openingCash, setOpeningCash] = useState('');
  const [openNote, setOpenNote] = useState('');
  const [chosenMethod, setMethod] = useState<CloseMethod>('MANUAL');
  const [drafts, setDrafts] = useState<DenominationDrafts>({});
  const [closeNote, setCloseNote] = useState('');
  const [closed, setClosed] = useState<CashShift | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Problems show only after the cashier presses Đóng ca, then follow the edits until the shift closes.
  const [submitted, setSubmitted] = useState(false);
  const dirty =
    Boolean(openingCash.trim() || openNote.trim() || closeNote.trim()) || Object.values(drafts).some(Boolean);
  useNavigationState(dirty, open.isPending || close.isPending, onNavigationState);
  const openingCashInput = useRef<ComponentRef<typeof MoneyInput>>(null);
  const openForm = useForm({
    errors: translateFieldErrors(openCashShiftFieldErrors({ openingCash }), translateMessage),
    order: openCashShiftFieldOrder,
    busy: open.isPending,
  });
  if (!current.data)
    return <QueryFeedback pending={current.isPending} error={current.error} onRetry={() => void current.refetch()} />;
  if (current.data.mode === 'OFF')
    return (
      <Text fontSize={13} color="$operationsTextMutedThemed">
        {translateUi('Cơ sở không dùng ca thu ngân.')}
      </Text>
    );
  const shift = current.data.shift?.status === 'OPEN' ? current.data.shift : null;
  const attention = cashShiftAttention(current.data);
  const rolloverRequired = apiErrorCode(open.error) === 'FINANCE_BUSINESS_DAY_ROLLOVER_REQUIRED';
  if (!shift) {
    const amount = parseMoney(openingCash);
    return (
      <YStack gap={12}>
        {closed && (
          <YStack gap={6}>
            <ToastNotice tone="info">{translateUi('Đã đóng ca.')}</ToastNotice>
            <ShiftSummary shift={closed} />
          </YStack>
        )}
        <Text fontSize={13}>
          {translateUi('Chưa có ca thu ngân đang mở cho ngày {0}.', formatBusinessDate(current.data.businessDate))}
        </Text>
        {canOpen ? (
          <Form
            form={openForm}
            onSubmit={() => {
              if (amount === null) return;
              open.mutate(
                { openingCash: amount, ...(openNote.trim() ? { note: openNote.trim() } : {}) },
                {
                  onSuccess: () => {
                    setOpeningCash('');
                    setOpenNote('');
                    setClosed(null);
                    openForm.reset();
                  },
                },
              );
            }}
          >
            <YStack gap={8}>
              <Label htmlFor="shift-opening-cash" fontSize={12}>
                {translateUi('Tiền đầu ca')}
              </Label>
              <FieldGroup control={openingCashInput} name="openingCash" label={translateUi('Tiền đầu ca')}>
                <MoneyInput
                  ref={openingCashInput}
                  id="shift-opening-cash"
                  locale={getUiDateLocale()}
                  maxLength={20}
                  value={openingCash}
                  onChangeText={setOpeningCash}
                />
              </FieldGroup>
              <Label htmlFor="shift-open-note" fontSize={12}>
                {translateUi('Ghi chú (không bắt buộc)')}
              </Label>
              <Input id="shift-open-note" maxLength={500} value={openNote} onChangeText={setOpenNote} />
              {rolloverRequired ? (
                <FieldProblem
                  id="shift-open-business-day-error"
                  text={translateUi(
                    'Ngày kinh doanh trước chưa chốt. Nhờ người có quyền chốt ngày trên Console, rồi thử mở ca lại.',
                  )}
                />
              ) : (
                <OperationError error={open.error} />
              )}
              <Form.Submit>{open.isPending ? translateUi('Đang mở ca…') : translateUi('Mở ca')}</Form.Submit>
            </YStack>
          </Form>
        ) : (
          <Text fontSize={12} color="$operationsTextMutedThemed">
            {translateUi('Bạn không có quyền mở ca thu ngân.')}
          </Text>
        )}
      </YStack>
    );
  }
  const negativeCash = shift.expectedCash < 0;
  const method = negativeCash ? 'MANUAL' : chosenMethod;
  const methodOptions: { value: CloseMethod; label: string }[] = [
    { value: 'MANUAL', label: translateUi('Kiểm đếm') },
    ...(!negativeCash ? [{ value: 'QUICK_SYSTEM' as const, label: translateUi('Theo hệ thống') }] : []),
  ];
  const count = parseDenominations(drafts);
  // R5-08: until a note count is typed the drawer is "not counted", never a variance of minus the expected cash.
  const started = countStarted(drafts);
  const counted = started && count ? countedTotal(count) : null;
  const problem = closeShiftProblem(shift, method, count, closeNote, started);
  const tally = closeTally(shift, method, count);
  const shown = submitted ? problem : null;
  return (
    <YStack gap={12}>
      {attention === 'overdue' && (
        <ToastNotice tone="error">{translateUi('Ca này thuộc ngày trước. Hãy đóng ca rồi mở ca mới.')}</ToastNotice>
      )}
      <ShiftSummary shift={shift} />
      {canClose ? (
        <YStack gap={8}>
          <ChoicePicker
            label={translateUi('Cách đóng ca')}
            value={method}
            options={methodOptions}
            onValueChange={setMethod}
          />
          {shown === 'handover-method' && (
            <FieldProblem id="shift-close-method-error" text={translateUi(closeProblemText['handover-method'])} />
          )}
          {negativeCash && (
            <Text role="status" fontSize={13} color="$operationsDangerTextThemed">
              {translateUi(
                'Tiền mặt dự kiến đang âm. Hãy kiểm đếm tiền thực tế và ghi chú chênh lệch trước khi đóng ca.',
              )}
            </Text>
          )}
          {method === 'MANUAL' && (
            <YStack gap={6}>
              {cashDenominations.map((value) => (
                <XStack key={value} gap={8} alignItems="center">
                  <Label htmlFor={`denomination-${value}`} flex={1} fontSize={13}>
                    {formatUiMoney(value)}
                  </Label>
                  <Input
                    id={`denomination-${value}`}
                    width={96}
                    inputMode="numeric"
                    maxLength={6}
                    aria-label={translateUi('Số tờ {0}', formatUiMoney(value))}
                    value={drafts[value] ?? ''}
                    onChangeText={(text: string) => setDrafts((previous) => ({ ...previous, [value]: text }))}
                  />
                </XStack>
              ))}
              <YStack gap={2}>
                <Row label={translateUi('Tiền mặt dự kiến')} value={formatUiMoney(shift.expectedCash)} />
                {counted === null ? (
                  <Row label={translateUi('Tiền đếm được')} value={translateUi('Chưa đếm')} muted />
                ) : (
                  <>
                    <Row label={translateUi('Tiền đếm được')} value={formatUiMoney(counted)} />
                    <Row
                      label={translateUi('Chênh lệch')}
                      value={formatUiMoney(counted - shift.expectedCash)}
                      alert={counted !== shift.expectedCash}
                    />
                  </>
                )}
              </YStack>
              {(shown === 'count' || shown === 'uncounted') && (
                <FieldProblem id="shift-close-count-error" text={translateUi(closeProblemText[shown])} />
              )}
            </YStack>
          )}
          <Label htmlFor="shift-close-note" fontSize={12}>
            {shift.modeAtOpen === 'HANDOVER' ? translateUi('Ghi chú giao ca') : translateUi('Ghi chú')}
          </Label>
          <Input
            id="shift-close-note"
            maxLength={500}
            value={closeNote}
            aria-invalid={shown === 'note'}
            aria-describedby={shown === 'note' ? 'shift-close-note-error' : undefined}
            onChangeText={setCloseNote}
          />
          {shown === 'note' && <FieldProblem id="shift-close-note-error" text={translateUi(closeProblemText.note)} />}
          {!confirming && <OperationError error={close.error} />}
          <Button
            disabled={close.isPending}
            onPress={() => {
              setSubmitted(true);
              if (problem !== null || tally === null) return;
              close.reset();
              setConfirming(true);
            }}
          >
            {translateUi('Đóng ca')}
          </Button>
          {confirming && tally && problem === null && (
            <CloseConfirmDialog
              shift={shift}
              tally={tally}
              pending={close.isPending}
              error={close.error}
              onCancel={() => setConfirming(false)}
              onConfirm={() =>
                close.mutate(
                  {
                    shiftId: shift.id,
                    closeMethod: method,
                    ...(method === 'MANUAL' && count ? { countedDenominations: count } : {}),
                    ...(closeNote.trim() ? { handoverNote: closeNote.trim() } : {}),
                  },
                  {
                    onError: (error) => {
                      if (apiErrorCode(error) === 'FINANCE_NEGATIVE_CASH_REQUIRES_COUNT') {
                        setMethod('MANUAL');
                        setConfirming(false);
                        void current.refetch();
                      }
                    },
                    onSuccess: (result) => {
                      setConfirming(false);
                      setSubmitted(false);
                      setClosed(result);
                      setDrafts({});
                      setCloseNote('');
                    },
                  },
                )
              }
            />
          )}
        </YStack>
      ) : (
        <Text fontSize={12} color="$operationsTextMutedThemed">
          {translateUi('Bạn không có quyền đóng ca thu ngân.')}
        </Text>
      )}
    </YStack>
  );
}
