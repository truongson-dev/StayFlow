import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  FieldGroup,
  Form,
  Input,
  InputOTP,
  Label,
  Text,
  ToastNotice,
  VerifyCodeButton,
  YStack,
  useForm,
} from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import {
  availabilityCodeFieldErrors,
  availabilityCodeFieldOrder,
  createChangeAccommodationAvailability,
} from '@repo/features/change-accommodation-availability';
import type { Accommodation } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';
import { resendCooldownKey, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError, useOtpResend } from '@/shared/lib';

export function AccommodationAvailabilityDialog({
  hotel,
  client,
  sessionScope,
  getScope,
  onClose,
}: {
  hotel: Accommodation;
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const scope = useRef(getScope);
  scope.current = getScope;
  const action = useMemo(
    () =>
      createChangeAccommodationAvailability({
        client,
        queryClient,
        sessionScope,
        accommodationId: hotel.id,
        getScope: () => scope.current(),
        onAvailabilityChanged: () => {},
      }),
    [client, queryClient, sessionScope, hotel.id],
  );
  useEffect(() => () => action.reset(), [action]);
  const suspending = hotel.status === 'active';
  const [proof, setProof] = useState(false);
  const [codeStep, setCodeStep] = useState(false);
  const waitKey = resendCooldownKey('suspend-accommodation', hotel.id);
  const resend = useOtpResend(waitKey);
  const [code, setCode] = useState('');
  const [operation, setOperation] = useState<'resume' | 'request' | 'verify' | null>(null);
  const busy = operation !== null;
  const [error, setError] = useState<unknown>(null);
  const pending = useRef(false);
  // Only the confirmation step asks for input: the emailed code.
  const codeInput = useRef<ComponentRef<typeof Input>>(null);
  const form = useForm({
    errors: codeStep ? translateFieldErrors(availabilityCodeFieldErrors(code), message) : {},
    order: availabilityCodeFieldOrder,
    busy,
  });
  async function execute(resending = false) {
    if (pending.current) return;
    setError(null);
    // A code request during the wait shows the countdown instead of sending.
    if (suspending && (resending || !codeStep) && resend.hold(waitKey)) return;
    pending.current = true;
    const next = !suspending ? 'resume' : !codeStep || resending ? 'request' : 'verify';
    setOperation(next);
    if (next === 'verify') resend.dismiss();
    try {
      if (next === 'resume') {
        await action.resume();
        onClose();
      } else if (next === 'request') {
        await action.requestSuspend();
        setProof(true);
        setCodeStep(true);
        setCode('');
        form.reset();
        resend.start(waitKey);
      } else {
        await action.suspend(code);
        onClose();
      }
    } catch (failure) {
      if (!resend.syncFailure(waitKey, failure)) setError(failure);
      setProof(action.hasProof());
      if (!action.hasProof()) setCode('');
    } finally {
      pending.current = false;
      setOperation(null);
    }
  }
  return (
    <Form form={form} onSubmit={() => void execute()}>
      <DesktopOverlay
        mode="dialog"
        title={t(suspending ? 'Tạm ngưng khách sạn' : 'Mở lại khách sạn')}
        onClose={() => {
          if (!pending.current) onClose();
        }}
        footer={
          <>
            <Button
              intent="outline"
              disabled={busy}
              onPress={() => {
                if (!pending.current) onClose();
              }}
            >
              {t('Hủy')}
            </Button>
            {/* Without a live proof the code cannot be confirmed. */}
            <VerifyCodeButton
              intent={suspending ? 'danger' : 'primary'}
              verifying={operation === 'verify'}
              disabled={busy || (codeStep && !proof)}
              onPress={() => form.submit(() => void execute())}
            >
              {t(
                busy
                  ? 'Đang xử lý…'
                  : suspending
                    ? codeStep
                      ? 'Xác nhận tạm ngưng'
                      : 'Gửi mã xác nhận'
                    : 'Xác nhận mở lại',
              )}
            </VerifyCodeButton>
          </>
        }
      >
        <YStack gap={16}>
          <Text fontWeight="700">{hotel.name}</Text>
          <Text>
            {t(
              suspending
                ? 'Nhân viên thường và khách lưu trú sẽ không thể truy cập khách sạn này trên StayFlow. Chủ khách sạn và quản lý vẫn truy cập được. Các khách sạn khác không bị ảnh hưởng.'
                : 'Cho phép nhân viên và khách lưu trú truy cập lại khách sạn này trên StayFlow.',
            )}
          </Text>
          {codeStep && (
            <YStack gap={8}>
              <Text muted>{t('Mã xác nhận được gửi tới email tài khoản đang thực hiện thao tác.')}</Text>
              <Label htmlFor="hotel-availability-code">{t('Mã xác nhận')}</Label>
              <FieldGroup control={codeInput} name="code" label={t('Mã xác nhận')}>
                <InputOTP
                  ref={codeInput}
                  id="hotel-availability-code"
                  aria-label={t('Mã xác nhận')}
                  aria-invalid={!!form.error('code')}
                  value={code}
                  onChangeText={setCode}
                  length={6}
                  required
                  disabled={busy || !proof}
                />
              </FieldGroup>
              <Button intent="outline" disabled={busy} onPress={() => void execute(true)}>
                {resend.remaining > 0 ? t('Gửi lại mã sau {0}s', resend.remaining) : t('Gửi lại mã')}
              </Button>
            </YStack>
          )}
          {(resend.message !== null || error !== null) && (
            <ToastNotice tone="error" eventKey={resend.message ?? error}>
              {message(resend.message ?? requestError(error, { verification: true }))}
            </ToastNotice>
          )}
        </YStack>
      </DesktopOverlay>
    </Form>
  );
}
