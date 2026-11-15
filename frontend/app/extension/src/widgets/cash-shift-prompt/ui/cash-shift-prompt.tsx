import { useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  FieldGroup,
  Form,
  Label,
  MoneyInput,
  Text,
  ToastNotice,
  XStack,
  YStack,
  useForm,
  InfoCallout,
} from '@di/ui';
import { CashShiftIllustration } from '@di/ui/cash-shift.web';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import {
  openCashShiftFieldErrors,
  openCashShiftFieldOrder,
  openCashShiftMutationOptions,
} from '@repo/features/open-cash-shift';
import { apiErrorCode } from '@repo/shared/api';
import { parseMoney, translateFieldErrors, zonedTime } from '@repo/shared/lib';
import {
  formatBusinessDate,
  formatUiMoney,
  getUiDateLocale,
  translateMessage,
  translateUi,
  useErrorText,
  useUiLanguage,
} from '@/shared/lib';
import { cashShiftPromptKey, type CashShiftAsk } from '../lib/cash-shift-prompt';
import { useCashShiftPrompt, type CashShiftPromptDependencies } from '../model/use-cash-shift-prompt';

interface Props {
  dependencies: CashShiftPromptDependencies;
  staffId: string;
  /** Native PMS, cash mode on, a running work shift and a cash shift permission. */
  enabled: boolean;
  /** Nothing else holds the screen (tour, hand-off, unsaved draft, work shift dialog, the cash shift screen itself). */
  clear: boolean;
  canOpen: boolean;
  canClose: boolean;
  canReadStaff: boolean;
  shiftEnd: string | null;
  shiftRemainingMs: () => number;
  foreground: boolean;
  /** The hotel's zone, in which the work shift end is written. */
  timeZone: string;
  /** Leads to the cash shift screen, where a shift is counted and closed. */
  onCloseShift: () => void;
}

/**
 * Asks the person on duty to open the cash shift when none is open and to close it before their work shift ends. It
 * follows the cash state on every load, never a click; "Để sau" holds it back until the Extension is opened again.
 */
export function CashShiftPrompt({ dependencies: d, clear, ...props }: Props) {
  useUiLanguage();
  const state = useCashShiftPrompt({ dependencies: d, ...props });
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const { prompt, businessDate } = state;
  if (!prompt || !businessDate || !clear) return null;
  const key = cashShiftPromptKey(prompt, businessDate, props.shiftEnd);
  if (dismissed.has(key)) return null;
  const later = () => setDismissed((previous) => new Set(previous).add(key));
  const close = () => {
    later();
    props.onCloseShift();
  };
  const end = props.shiftEnd ? zonedTime(props.shiftEnd, props.timeZone) : '';
  return prompt.kind === 'open' ? (
    <OpenPrompt dependencies={d} onLater={later} />
  ) : prompt.kind === 'close-first' ? (
    <CloseFirstPrompt
      prompt={prompt}
      who={state.openerName}
      canClose={props.canClose}
      onLater={later}
      onClose={close}
    />
  ) : (
    <ClosingSoonPrompt prompt={prompt} end={end} onLater={later} onClose={close} />
  );
}

function OpenPrompt({ dependencies: d, onLater }: { dependencies: CashShiftPromptDependencies; onLater: () => void }) {
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const open = useMutation(openCashShiftMutationOptions({ ...d, queryClient }));
  const [openingCash, setOpeningCash] = useState('');
  const input = useRef<ComponentRef<typeof MoneyInput>>(null);
  const form = useForm({
    errors: translateFieldErrors(openCashShiftFieldErrors({ openingCash }), translateMessage),
    order: openCashShiftFieldOrder,
    busy: open.isPending,
  });
  const amount = parseMoney(openingCash);
  const rolloverRequired = apiErrorCode(open.error) === 'FINANCE_BUSINESS_DAY_ROLLOVER_REQUIRED';
  return (
    <ContentDialog
      title={translateUi('Mở ca thu ngân')}
      closeLabel={translateUi('Để sau')}
      closePlacement="header"
      closeDisabled={open.isPending}
      hero={<CashShiftIllustration kind="open" />}
      onClose={onLater}
    >
      <Form
        form={form}
        onSubmit={() => {
          if (amount === null) return;
          open.mutate(
            { openingCash: amount },
            {
              // Someone else opened (or closed for the day) first: read the state again instead of asking twice.
              onError: (error) => {
                const code = apiErrorCode(error);
                if (code === 'FINANCE_SHIFT_ALREADY_OPEN' || code === 'FINANCE_DAILY_SHIFT_ALREADY_CLOSED')
                  void queryClient.invalidateQueries({
                    queryKey: cashShiftKeys.all(d.sessionScope, d.accommodationId),
                  });
              },
            },
          );
        }}
      >
        <YStack gap={12}>
          <Text textAlign="center">{translateUi('Đếm tiền trong két rồi nhập số tiền đầu ca.')}</Text>
          <Label htmlFor="cash-prompt-opening" fontSize={12}>
            {translateUi('Tiền đầu ca')}
          </Label>
          <FieldGroup control={input} name="openingCash" label={translateUi('Tiền đầu ca')}>
            <MoneyInput
              ref={input}
              id="cash-prompt-opening"
              locale={getUiDateLocale()}
              maxLength={20}
              value={openingCash}
              onChangeText={setOpeningCash}
            />
          </FieldGroup>
          {rolloverRequired ? (
            <Text role="alert" fontSize={12} lineHeight={16} color="$operationsDangerTextThemed">
              {translateUi(
                'Ngày kinh doanh trước chưa chốt. Nhờ người có quyền chốt ngày trên Console, rồi thử mở ca lại.',
              )}
            </Text>
          ) : (
            open.error && <ToastNotice eventKey={open.error}>{errorText(open.error)}</ToastNotice>
          )}
          <ContentDialogActions>
            <XStack gap={10} flexWrap="wrap" justifyContent="space-between" alignItems="center">
              <Button intent="ghost" disabled={open.isPending} onPress={onLater}>
                {translateUi('Để sau')}
              </Button>
              <Form.Submit>{open.isPending ? translateUi('Đang mở ca…') : translateUi('Mở ca')}</Form.Submit>
            </XStack>
          </ContentDialogActions>
        </YStack>
      </Form>
    </ContentDialog>
  );
}

function CloseFirstPrompt({
  prompt,
  who,
  canClose,
  onLater,
  onClose,
}: {
  prompt: Extract<CashShiftAsk, { kind: 'close-first' }>;
  /** The person who opened the shift, when their name is readable. */
  who: string | null;
  canClose: boolean;
  onLater: () => void;
  onClose: () => void;
}) {
  const name =
    who ?? (prompt.shift.openedBy.type === 'OWNER' ? translateUi('Chủ khách sạn') : translateUi('Một đồng nghiệp'));
  const date = formatBusinessDate(prompt.shift.businessDate);
  return (
    <ContentDialog
      title={translateUi('Cần đóng ca trước')}
      closeLabel={translateUi('Để sau')}
      closePlacement="header"
      hero={<CashShiftIllustration kind="closing" />}
      onClose={onLater}
    >
      <Text textAlign="center">
        {prompt.reason === 'overdue'
          ? translateUi('Ca thu ngân ngày {0} của {1} chưa đóng. Đóng ca đó trước khi mở ca mới.', date, name)
          : translateUi('{0} vẫn đang giữ ca thu ngân. Đóng ca đó trước khi mở ca của bạn.', name)}
      </Text>
      <InfoCallout>{translateUi('Phải có trong két: {0}', formatUiMoney(prompt.shift.expectedCash))}</InfoCallout>
      {!canClose && (
        <Text muted textAlign="center">
          {translateUi('Bạn không có quyền đóng ca thu ngân. Nhờ người có quyền xử lý.')}
        </Text>
      )}
      <ContentDialogActions>
        <XStack gap={10} flexWrap="wrap" justifyContent="space-between" alignItems="center">
          <Button intent="ghost" onPress={onLater}>
            {translateUi('Để sau')}
          </Button>
          {canClose && <Button onPress={onClose}>{translateUi('Đóng ca')}</Button>}
        </XStack>
      </ContentDialogActions>
    </ContentDialog>
  );
}

function ClosingSoonPrompt({
  prompt,
  end,
  onLater,
  onClose,
}: {
  prompt: Extract<CashShiftAsk, { kind: 'closing-soon' }>;
  end: string;
  onLater: () => void;
  onClose: () => void;
}) {
  return (
    <ContentDialog
      title={translateUi('Sắp hết giờ làm')}
      closeLabel={translateUi('Để sau')}
      closePlacement="header"
      hero={<CashShiftIllustration kind="closing" />}
      onClose={onLater}
    >
      <Text textAlign="center">
        {translateUi('Ca của bạn kết thúc lúc {0}. Đếm két và đóng ca thu ngân trước khi về.', end)}
      </Text>
      <InfoCallout>{translateUi('Phải có trong két: {0}', formatUiMoney(prompt.shift.expectedCash))}</InfoCallout>
      <ContentDialogActions>
        <YStack gap={10}>
          <XStack gap={10} flexWrap="wrap" justifyContent="space-between" alignItems="center">
            <Button intent="ghost" onPress={onLater}>
              {translateUi('Để sau')}
            </Button>
            <Button onPress={onClose}>{translateUi('Đóng ca')}</Button>
          </XStack>
          {prompt.lastCloser && (
            <Button intent="outline" onPress={onLater}>
              {translateUi('Còn người vào sau')}
            </Button>
          )}
        </YStack>
      </ContentDialogActions>
    </ContentDialog>
  );
}
