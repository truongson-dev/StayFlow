'use client';

import { GuestPushEnrollment } from '@/widgets/guest-push-enrollment';

import { useCallback, useEffect, useRef, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ToastNotice, Button, LoadFailedState, LogOut, Spinner, Text, YStack, type UITheme } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import type { Message } from '@repo/shared/i18n';
import { createHttpClient } from '@repo/shared/api';
import {
  GuestDeviceStayEndedError,
  GuestDeviceAdoptionSupersededError,
  GuestDeviceSessionUncertainError,
} from '@repo/features/adopt-guest-device-session';
import { GuestEntryPage } from '@/pages/guest-entry';
import { GuestService } from './guest-service';
import { GuestShell } from './guest-shell';
import {
  requestGuestPushEntry,
  consumeGuestQrFromLocation,
  readGuestOrigin,
  readHotelCheckinLink,
  getGuestLanguage,
  setGuestTheme,
  subscribeGuestQrLocation,
  useGuestTheme,
  usePwaLifecycle,
} from '@/shared/platform';
import { describeRequestError, useGuestText } from '@/shared/lib';
import { basePath, createPwaConfig } from '../config';
import {
  createGuestRuntime,
  LanguageProvider,
  pwaTelemetry,
  type GuestOperations,
  type GuestRuntime,
} from '../providers';
import { UIRegistry } from '../providers/ui-registry';
import { HotelQrCheckError, verifyHotelQr } from './verify-hotel-qr';
import { GuestTermsGate } from '@/widgets/guest-terms';
import { useGuestTerms } from './use-guest-terms';
import { useClientErrorReporting } from './use-client-error-reporting';

export function PwaApp() {
  const theme = useGuestTheme();
  useClientErrorReporting();
  return (
    <LanguageProvider>
      <UIRegistry theme={theme}>
        <GuestBootstrap theme={theme} />
      </UIRegistry>
    </LanguageProvider>
  );
}

function GuestBootstrap({ theme }: { theme: UITheme }) {
  const terms = useGuestTerms();
  const [runtime, setRuntime] = useState<GuestRuntime | null>(null);
  const [operations, setOperations] = useState<GuestOperations | null>(null);
  const [pending, setPending] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState(false);
  const explicitLeave = useRef(false);
  const [error, setError] = useState(false);
  const [errorDetail, setErrorDetail] = useState<Message | null>(null);
  const [expired, setExpired] = useState(false);
  const [stayEnded, setStayEnded] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const current = useRef<GuestOperations | null>(null);
  const activeRestore = useRef<(() => Promise<void>) | null>(null);
  const activeAdopt = useRef<((value: string) => Promise<void>) | null>(null);
  const initialQr = useRef<string | null | undefined>(undefined);
  const lifecycle = usePwaLifecycle();
  const { t, message } = useGuestText();

  useEffect(() => {
    const config = createPwaConfig(readGuestOrigin());
    const telemetry = pwaTelemetry(config.apiBaseUrl);
    const next = createGuestRuntime({ baseUrl: config.apiBaseUrl, telemetry });
    let active = true;
    let attempt = 0;
    let adopting = false;
    let hotelCheck: AbortController | undefined;
    const publicClient = createHttpClient({ baseUrl: config.apiBaseUrl, getLanguage: getGuestLanguage, telemetry });
    setRuntime(next);
    const activate = () => {
      const identity = next.sessionStore.getState().session?.identity;
      if (!identity) return;
      if (current.current?.dependencies.sessionScope === next.getSessionScope()) {
        setOperations({ ...current.current, identity });
      } else {
        current.current?.dispose();
        const scope = next.operations();
        current.current = scope;
        setOperations(scope);
      }
      setExpired(false);
      setStayEnded(false);
    };
    const stop = next.sessionStore.subscribe((state, previous) => {
      if (!active) return;
      if (state.session) {
        if (!adopting && (state.scopeId !== previous.scopeId || state.session.identity !== previous.session?.identity))
          activate();
      } else {
        current.current?.dispose();
        current.current = null;
        setOperations(null);
        if (previous.session && !adopting && !explicitLeave.current) {
          if (next.takeStayEnded()) {
            setStayEnded(true);
            setExpired(false);
          } else setExpired(true);
        }
      }
    });
    const restoreDevice = async () => {
      const generation = ++attempt;
      setRestoring(true);
      setRestoreError(false);
      setExpired(false);
      setStayEnded(false);
      try {
        const identity = await next.restore();
        if (active && generation === attempt && identity) activate();
      } catch (cause) {
        if (active && generation === attempt && !(cause instanceof GuestDeviceAdoptionSupersededError)) {
          if (cause instanceof GuestDeviceStayEndedError) {
            setStayEnded(true);
            setExpired(false);
          } else setRestoreError(true);
        }
      } finally {
        if (active && generation === attempt) setRestoring(false);
      }
    };
    activeRestore.current = restoreDevice;
    const applyQr = async (value: string) => {
      const generation = ++attempt;
      hotelCheck?.abort();
      adopting = true;
      initialQr.current = value;
      setPending(true);
      setRestoring(false);
      setRestoreError(false);
      setError(false);
      setErrorDetail(null);
      setStayEnded(false);
      try {
        setExpired(false);
        const hotelLink = readHotelCheckinLink(value, {
          origin: readGuestOrigin(),
          basePath,
        });
        if (hotelLink) {
          hotelCheck = new AbortController();
          await verifyHotelQr(publicClient, hotelLink.accommodationId, hotelCheck.signal);
          if (active && generation === attempt) window.location.assign(hotelLink.path);
          return;
        }
        await next.adoptQr(value);
        if (!active || generation !== attempt) return;
        activate();
      } catch (cause) {
        if (active && generation === attempt) {
          if (cause instanceof GuestDeviceSessionUncertainError) setRestoreError(true);
          else if (cause instanceof GuestDeviceStayEndedError && !current.current) setStayEnded(true);
          else {
            setError(true);
            setErrorDetail(
              cause instanceof HotelQrCheckError
                ? {
                    key:
                      cause.reason === 'not-found'
                        ? 'Không tìm thấy khách sạn hoặc khách sạn chưa nhận khai báo. Vui lòng xin lại mã QR từ lễ tân.'
                        : cause.reason === 'timeout'
                          ? 'Kiểm tra mã QR quá lâu. Kiểm tra mạng rồi quét lại.'
                          : 'Chưa kết nối được với khách sạn. Kiểm tra mạng rồi quét lại mã QR.',
                  }
                : describeRequestError(cause),
            );
          }
        }
      } finally {
        if (generation === attempt) adopting = false;
        if (active && generation === attempt) {
          initialQr.current = null;
          setPending(false);
        }
      }
    };
    activeAdopt.current = applyQr;
    const stopQr = subscribeGuestQrLocation((value) => {
      void applyQr(value);
    });
    if (initialQr.current === undefined) initialQr.current = consumeGuestQrFromLocation();
    if (initialQr.current) void applyQr(initialQr.current);
    else void restoreDevice();
    return () => {
      active = false;
      hotelCheck?.abort();
      stop();
      stopQr();
      if (activeRestore.current === restoreDevice) activeRestore.current = null;
      if (activeAdopt.current === applyQr) {
        activeAdopt.current = null;
        current.current = null;
      }
      void next.dispose();
    };
  }, []);

  const adopt = useCallback(async (value: string) => {
    await activeAdopt.current?.(value);
  }, []);
  const identity = operations?.identity;
  const hotel =
    identity?.accommodationName && identity.roomCode
      ? { accommodationName: identity.accommodationName, roomCode: identity.roomCode }
      : null;

  return (
    <GuestShell
      theme={theme}
      setTheme={setGuestTheme}
      hotel={hotel}
      actions={
        operations && (
          <Button
            icon={LogOut}
            compactIcon
            intent="ghost"
            iconOnly
            aria-label={t('Thoát')}
            disabled={leaving || pending}
            onPress={() => {
              setLeaveError(false);
              setConfirmLeave(true);
            }}
          />
        )
      }
    >
      {operations && pending && <Text role="status">{t('Đang xác thực mã QR mới…')}</Text>}

      {/* Leaving ends the room session on this device; coming back needs the room QR again, so it is confirmed. */}
      {runtime && confirmLeave && (
        <ContentDialog
          title={t('Thoát khỏi phòng?')}
          closeLabel={t('Ở lại')}
          closeDisabled={leaving}
          onClose={() => setConfirmLeave(false)}
        >
          <Text>{t('Để tiếp tục dùng dịch vụ, bạn sẽ cần quét lại mã QR của phòng.')}</Text>
          {leaveError && (
            <Text role="alert" color="$actionDangerTextThemed">
              {t('Chưa thoát được phiên trên thiết bị. Kiểm tra mạng rồi thử lại.')}
            </Text>
          )}
          <Button
            disabled={leaving}
            onPress={() => {
              explicitLeave.current = true;
              setLeaving(true);
              setLeaveError(false);
              void runtime
                .leave()
                .then(() => {
                  setConfirmLeave(false);
                  setExpired(false);
                  setStayEnded(false);
                })
                .catch(() => setLeaveError(true))
                .finally(() => {
                  explicitLeave.current = false;
                  setLeaving(false);
                });
            }}
          >
            {leaving ? t('Đang thoát…') : leaveError ? t('Thử lại') : t('Thoát')}
          </Button>
        </ContentDialog>
      )}

      {operations && error && (
        <ToastNotice tone="warning" eventKey={errorDetail ?? error}>
          {errorDetail ? message(errorDetail) : t('Chưa xác thực được mã QR mới. Vui lòng kiểm tra lại.')}
        </ToastNotice>
      )}
      {!runtime && (
        <Spinner size="small" width={28} height={28} alignSelf="center" aria-label={t('Đang mở ứng dụng')} />
      )}
      {runtime && (
        <QueryClientProvider client={runtime.queryClient}>
          {operations ? (
            <>
              <GuestPushEnrollment
                key={operations.dependencies.sessionScope}
                client={operations.dependencies.client}
                sessionScope={operations.dependencies.sessionScope}
                accommodationId={operations.dependencies.accommodationId}
                reservationId={operations.identity.id}
              />
              {terms.acknowledged ? (
                <GuestService key={operations.dependencies.sessionScope} operations={operations} />
              ) : (
                <GuestTermsGate
                  checked={terms.checked}
                  onCheckedChange={terms.setChecked}
                  onContinue={() => {
                    requestGuestPushEntry();
                    terms.acknowledge();
                  }}
                />
              )}
            </>
          ) : restoring ? (
            <YStack flex={1} minHeight={0} alignItems="center" justifyContent="center" gap="$sm">
              <Spinner
                size="small"
                width={28}
                height={28}
                alignSelf="center"
                aria-label={t('Đang khôi phục phiên trên thiết bị')}
              />
              <Text variant="caption" muted>
                {t('Đang khôi phục phiên trên thiết bị')}
              </Text>
            </YStack>
          ) : restoreError ? (
            <YStack flex={1} minHeight={0} padding="$md" justifyContent="center">
              <LoadFailedState
                message={t('Chưa khôi phục được phiên. Kiểm tra mạng rồi thử lại.')}
                onRetry={() => void activeRestore.current?.()}
              />
            </YStack>
          ) : (
            <YStack flex={1} minHeight={0}>
              {expired && (
                <ToastNotice tone="warning">
                  {t('Phiên sử dụng đã kết thúc. Vui lòng quét lại mã QR còn hiệu lực.')}
                </ToastNotice>
              )}
              <GuestEntryPage
                basePath={basePath}
                onScan={adopt}
                pending={pending}
                error={error}
                errorDetail={errorDetail}
                stayEnded={stayEnded}
                onDismissStayEnded={() => setStayEnded(false)}
                installAvailable={lifecycle.installAvailable}
                onInstall={() => {
                  void lifecycle.install();
                }}
              />
            </YStack>
          )}
        </QueryClientProvider>
      )}
    </GuestShell>
  );
}
