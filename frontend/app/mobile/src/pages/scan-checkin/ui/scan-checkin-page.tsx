import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Card, QrCode, ScrollView, Text, ToastNotice, YStack } from '@di/ui';
import { parseCheckinGroupCode } from '@repo/entities/checkin-group';
import { sendCheckinHandoffMutationOptions } from '@repo/features/send-checkin-handoff';
import { ApiRequestError, isApiErrorCode, type HttpClient } from '@repo/shared/api';
import { openCameraSettings, useQrCameraPermission } from '../../../shared/platform';
import { useMobileText } from '../../../shared/lib';
import { CameraPermissionCard } from './camera-permission-card';
import { CheckinQrScanner } from './checkin-qr-scanner';

export function ScanCheckinPage({
  dependencies,
  active,
}: {
  dependencies: { client: HttpClient; accommodationId: string };
  active: boolean;
}) {
  const { t, errorText } = useMobileText();
  const [permission, requestPermission, getPermission] = useQrCameraPermission();
  const [permissionError, setPermissionError] = useState<unknown>(null);
  const requested = useRef(false);
  const locked = useRef(false);
  const [code, setCode] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<'other-accommodation' | 'unreadable' | null>(null);
  const send = useMutation(sendCheckinHandoffMutationOptions(dependencies));
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && !requested.current) {
      requested.current = true;
      void requestPermission().catch(setPermissionError);
    }
  }, [permission, requestPermission]);
  useEffect(() => {
    if (active)
      void getPermission()
        .then(() => setPermissionError(null))
        .catch(setPermissionError);
  }, [active, getPermission]);
  const scan = (value: string) => {
    if (locked.current || !active) return;
    locked.current = true;
    const parsed = parseCheckinGroupCode(value, dependencies.accommodationId);
    if ('problem' in parsed) {
      setInvalid(parsed.problem === 'other-accommodation' ? parsed.problem : 'unreadable');
      return;
    }
    setCode(parsed.code);
    send.mutate(parsed.code);
  };
  const again = () => {
    send.reset();
    setCode(null);
    setInvalid(null);
    locked.current = false;
  };
  const failure =
    send.error instanceof ApiRequestError && send.error.error.kind === 'http' ? send.error.error.code : undefined;
  const offline = isApiErrorCode(failure) && failure === 'GUEST_CHECKIN_DESK_OFFLINE';
  if (permission?.granted && active && !code && !invalid) {
    return (
      <CheckinQrScanner
        title={t('Quét mã khai báo của khách')}
        instruction={t('Di chuyển camera đến mã QR để quét.')}
        hint={t('Mở ứng dụng lễ tân trên máy tính bằng cùng tài khoản. Mã quét sẽ được chuyển sang đó để nhận phòng.')}
        active={!send.isPending}
        onCode={scan}
        notice={
          permissionError != null ? (
            <ToastNotice tone="error">{t('Không thể truy cập camera. Vui lòng thử lại.')}</ToastNotice>
          ) : undefined
        }
      />
    );
  }
  return (
    <ScrollView flex={1} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <YStack flexGrow={1} justifyContent="center" gap="$lg" padding="$md" paddingHorizontal="$lg">
        {(!permission || permission.granted) && (
          <YStack gap="$sm" alignItems="center">
            <QrCode size={32} color="$primary" />
            <Text variant="subtitle" fontWeight="bold">
              {t('Quét mã khai báo của khách')}
            </Text>
          </YStack>
        )}
        {permission && !permission.granted && (
          <YStack flex={1} alignItems="center" paddingTop={12} paddingBottom={20}>
            <CameraPermissionCard
              canAskAgain={permission.canAskAgain}
              onRequest={() =>
                void (permission.canAskAgain ? requestPermission() : openCameraSettings()).catch(setPermissionError)
              }
            />
          </YStack>
        )}
        {permissionError != null && (
          <ToastNotice tone="error">{t('Không thể truy cập camera. Vui lòng thử lại.')}</ToastNotice>
        )}
        {code && (
          <Card>
            <Card.Content>
              <YStack gap="$sm" alignItems="center">
                {/* An explicit line height keeps the large code from being clipped by the body text line box. */}
                <Text fontSize={28} lineHeight={36} fontWeight="600" letterSpacing={2} textAlign="center">
                  {code}
                </Text>
                <Text muted textAlign="center">
                  {send.isPending
                    ? t('Đang chuyển mã đến ứng dụng lễ tân…')
                    : send.isSuccess
                      ? t('Đã chuyển mã. Tiếp tục nhận phòng trên ứng dụng lễ tân.')
                      : t('Chưa chuyển được mã.')}
                </Text>
              </YStack>
            </Card.Content>
          </Card>
        )}
        {invalid && (
          <ToastNotice tone="error">
            {invalid === 'other-accommodation'
              ? t('Mã QR này thuộc cơ sở lưu trú khác.')
              : t('Không đọc được mã QR khai báo.')}
          </ToastNotice>
        )}
        {send.isError && (
          <ToastNotice tone="error" eventKey={send.error}>
            {offline
              ? t('Ứng dụng lễ tân trên máy tính chưa kết nối. Mở ứng dụng bằng cùng tài khoản rồi thử lại.')
              : errorText(send.error)}
          </ToastNotice>
        )}
        {send.isError && code && <Button onPress={() => send.mutate(code)}>{t('Gửi lại mã')}</Button>}
        {(code || invalid) && (
          <Button intent="outline" disabled={send.isPending} onPress={again}>
            {t('Quét mã khác')}
          </Button>
        )}
        {(!permission || permission.granted) && (
          <Text muted textAlign="center" fontSize={14} lineHeight={21}>
            {t('Mở ứng dụng lễ tân trên máy tính bằng cùng tài khoản. Mã quét sẽ được chuyển sang đó để nhận phòng.')}
          </Text>
        )}
      </YStack>
    </ScrollView>
  );
}
