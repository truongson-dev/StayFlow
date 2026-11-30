import { useEffect, useRef, useState } from 'react';
import {
  ToastNotice,
  MobileSubHeader,
  Bell,
  Button,
  Clipboard,
  MessageSquareText,
  QrCode,
  Spinner,
  SvgAsset,
  guestRoomWelcomeAsset,
  Text,
  XStack,
  YStack,
} from '@di/ui';
import {
  readHotelCheckinLink,
  startQrScanner,
  useElementSize,
  useGuestViewport,
  type QrDetection,
} from '@/shared/platform';
import { guestCredentialFromQr } from '@repo/features/adopt-guest-session';
import type { Message } from '@repo/shared/i18n';
import { useGuestText } from '@/shared/lib';
import { CameraPreview } from '@di/ui/camera-preview.web';
import { StayEndedView } from './stay-ended-view';

export function GuestEntryPage({
  basePath,
  onScan,
  pending,
  error,
  errorDetail,
  stayEnded,
  onDismissStayEnded,
  installAvailable,
  onInstall,
}: {
  /** Deployed sub-path a hotel check-in QR must live under. */
  basePath: string;
  onScan: (value: string) => Promise<void>;
  pending: boolean;
  error: boolean;
  /** Copy for a specific backend rejection; when null the page shows its generic QR recovery text. */
  errorDetail: Message | null;
  /** R6-web-22: the scanned QR or the ended session belongs to a stay that is over. */
  stayEnded: boolean;
  onDismissStayEnded: () => void;
  installAvailable: boolean;
  onInstall: () => void;
}) {
  const { t, message } = useGuestText();
  const viewport = useGuestViewport();
  const frame = useElementSize<HTMLElement>();
  const visual = useElementSize<HTMLElement>();
  const benefits = useElementSize<HTMLElement>();
  const cameraHeading = useElementSize<HTMLElement>();
  const cameraActions = useElementSize<HTMLElement>();
  const cameraViewport = useElementSize<HTMLElement>();
  const availableHeight = frame.height || Math.max(0, (viewport.height || 568) - 64);
  const compact = availableHeight < 650;
  const naturalIllustrationHeight = ((frame.width || viewport.width || 320) - 24) * (330 / 480);
  const illustrationHeight = Math.max(
    0,
    compact
      ? Math.min(naturalIllustrationHeight, visual.height - (benefits.height || 96) - 8)
      : naturalIllustrationHeight,
  );
  const cameraHeight = Math.max(
    0,
    cameraViewport.height ||
      availableHeight - (cameraHeading.height || 124) - (cameraActions.height || 78) - (compact ? 32 : 56),
  );
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const [detection, setDetection] = useState<QrDetection | null>(null);
  const [wrongQr, setWrongQr] = useState(false);
  const scan = useRef(onScan);
  scan.current = onScan;
  useEffect(() => {
    if (!scanning || !video.current) return;
    const abort = new AbortController();
    setDetection(null);
    setWrongQr(false);
    const failed = () => {
      setCameraError(true);
      setScanning(false);
    };
    void startQrScanner(video.current, {
      signal: abort.signal,
      accepts: (raw) => {
        try {
          if (!readHotelCheckinLink(raw, { origin: window.location.origin, basePath })) guestCredentialFromQr(raw);
          setWrongQr(false);
          return true;
        } catch {
          setWrongQr(true);
          setScanning(false);
          return false;
        }
      },
      onDetection: setDetection,
      onResult: (value) => {
        setScanning(false);
        void scan.current(value);
      },
      onError: failed,
    }).catch(() => {
      if (!abort.signal.aborted) failed();
    });
    return () => abort.abort();
  }, [scanning]);
  function beginScan() {
    setCameraError(false);
    setWrongQr(false);
    setScanning(true);
  }
  return (
    <YStack
      ref={frame.ref}
      flex={1}
      minHeight={0}
      paddingHorizontal="$md"
      paddingVertical={compact ? 8 : 16}
      gap={compact ? 8 : 12}
    >
      {scanning ? (
        <>
          <YStack ref={cameraHeading.ref} gap={8} flexShrink={0}>
            <MobileSubHeader
              presentation="guest"
              headingLevel={1}
              title={t('Quét mã QR')}
              onBack={() => setScanning(false)}
            />
            <Text fontWeight="600">{t('Đưa mã QR khách sạn hoặc phòng vào camera')}</Text>
            <Text muted>{t('Giữ mã QR trong khung hình.')}</Text>
          </YStack>
          <YStack ref={cameraViewport.ref} flex={1} minHeight={0} justifyContent="center">
            <CameraPreview
              videoRef={video}
              label={t('Camera quét mã QR')}
              detection={detection}
              maxHeight={cameraHeight}
            />
          </YStack>
          <YStack ref={cameraActions.ref} gap={8} flexShrink={0}>
            <XStack gap="$sm" justifyContent="center" alignItems="center">
              <Spinner />
              <Text role="status">{t('Đang tìm mã QR…')}</Text>
            </XStack>
            <Button intent="outline" onPress={() => setScanning(false)}>
              {t('Dừng quét')}
            </Button>
          </YStack>
        </>
      ) : stayEnded ? (
        <StayEndedView
          compact={compact}
          onScanAnother={() => {
            onDismissStayEnded();
            beginScan();
          }}
        />
      ) : (
        <>
          <YStack gap={4} flexShrink={0}>
            <Text role="heading" aria-level={1} variant="hero">
              {t('Một kỳ nghỉ, mọi tiện nghi.')}
            </Text>
            <Text muted>{t('Dịch vụ khách sạn ngay trên điện thoại của bạn.')}</Text>
          </YStack>
          <YStack
            ref={visual.ref}
            flex={compact ? 1 : undefined}
            flexShrink={compact ? 1 : 0}
            minHeight={0}
            alignItems="center"
            gap={8}
          >
            {illustrationHeight >= 32 && (
              <YStack alignItems="center" width="100%" height={illustrationHeight} flexShrink={0} aria-hidden>
                <SvgAsset
                  asset={guestRoomWelcomeAsset}
                  width={illustrationHeight * (480 / 330)}
                  height={illustrationHeight}
                />
              </YStack>
            )}
            <YStack
              ref={benefits.ref}
              width="100%"
              gap="$sm"
              padding="$sm"
              borderRadius="$radius.surface"
              backgroundColor="$subtle"
              flexShrink={0}
            >
              {[
                { icon: Bell, title: 'Gửi yêu cầu dịch vụ' },
                { icon: Clipboard, title: 'Theo dõi tiến độ hỗ trợ' },
                { icon: MessageSquareText, title: 'Nhắn tin với nhân viên' },
              ].map(({ icon: Icon, title }) => (
                <XStack key={title} gap={8} alignItems="center">
                  <Icon size={20} color="$actionTextThemed" />
                  <Text flex={1} variant={compact ? 'caption' : 'body'}>
                    {t(title)}
                  </Text>
                </XStack>
              ))}
            </YStack>
          </YStack>
          <YStack gap={8} flexShrink={0}>
            <Text variant="caption" muted>
              {t('Quét mã QR do lễ tân cung cấp để bắt đầu.')}
            </Text>
            <Button icon={pending ? undefined : QrCode} disabled={pending} onPress={beginScan}>
              {pending ? (
                <>
                  <Spinner color="$primaryForeground" />
                  <Text role="status" color="$primaryForeground">
                    {t('Đang kiểm tra mã QR…')}
                  </Text>
                </>
              ) : (
                t('Quét mã QR')
              )}
            </Button>
            <Text variant="caption" muted>
              {t('Có thể dùng camera điện thoại để mở liên kết QR.')}
            </Text>
            {installAvailable && (
              <Button intent="outline" onPress={onInstall}>
                {t('Cài ứng dụng')}
              </Button>
            )}
          </YStack>
          {wrongQr && (
            <ToastNotice tone="error">
              {t('Mã QR này không được hỗ trợ. Hãy quét mã QR khách sạn hoặc mã QR phòng do lễ tân cung cấp.')}
            </ToastNotice>
          )}
          {error && !wrongQr && (
            <ToastNotice tone="error">
              {errorDetail
                ? message(errorDetail)
                : t(
                    'Mã QR không hợp lệ, đã hết hạn hoặc chưa kết nối được. Vui lòng quét lại; liên hệ lễ tân nếu cần mã mới.',
                  )}
            </ToastNotice>
          )}
          {cameraError && (
            <ToastNotice tone="error">
              {t('Không mở được camera. Hãy cấp quyền camera hoặc dùng camera điện thoại quét và mở liên kết QR.')}
            </ToastNotice>
          )}
        </>
      )}
    </YStack>
  );
}
