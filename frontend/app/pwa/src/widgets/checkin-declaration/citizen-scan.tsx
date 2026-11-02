import { useEffect, useRef, useState } from 'react';
import { Button, Pause, Play, Text, XStack, YStack } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { CheckinStepIllustration } from '@di/ui/checkin-journey.web';
import { CameraPreview } from '@di/ui/camera-preview.web';
import { parseCitizenQr, type CitizenQrPerson } from '@repo/features/declare-checkin-group';
import {
  cameraIssue,
  requestQrCamera,
  startQrScanner,
  prepareQrDecoder,
  type QrDecoder,
  type QrGuidance,
  type CameraIssue,
  type QrDetection,
} from '@/shared/platform';
import { useGuestText } from '@/shared/lib';

const qualityGuidance: Record<Exclude<QrGuidance, 'ready'>, string> = {
  search: 'Đưa toàn bộ mã QR vào khung.',
  dark: 'Đưa thẻ đến nơi sáng hơn.',
  glare: 'Có thể bị lóa. Nghiêng nhẹ thẻ để tránh phản chiếu.',
  small: 'Mã QR còn nhỏ. Đưa thẻ gần hơn một chút.',
  blur: 'Giữ yên để camera lấy nét.',
  motion: 'Giữ điện thoại ổn định.',
  near: 'Lùi thẻ ra một chút để camera lấy nét.',
  clipped: 'Đưa toàn bộ mã QR vào khung.',
  tilt: 'Giữ mặt thẻ song song với camera.',
};

const guidance: Record<CameraIssue, string> = {
  blocked:
    'Camera chưa được cho phép. Mở cài đặt quyền của trang web trong trình duyệt, chọn Camera → Cho phép, rồi bấm Thử lại camera.',
  unavailable: 'Thiết bị chưa có camera khả dụng. Bạn có thể nhập thông tin bằng tay để tiếp tục.',
  busy: 'Camera đang được ứng dụng khác sử dụng. Đóng ứng dụng đang dùng camera rồi bấm Thử lại camera.',
  unsupported:
    'Trình duyệt này chưa mở được camera. Mở liên kết bằng Safari hoặc Chrome, hoặc nhập thông tin bằng tay.',
  interrupted: 'Camera đã dừng. Bấm Thử lại camera để quét tiếp.',
  decoder: 'Chưa đọc được QR từ camera. Thử lại camera hoặc nhập thông tin bằng tay; thông tin đã nhập vẫn còn.',
};

export function CitizenScan({ onRead, onManual }: { onRead: (person: CitizenQrPerson) => void; onManual: () => void }) {
  const { t } = useGuestText();
  const video = useRef<HTMLVideoElement>(null);
  const read = useRef(onRead);
  read.current = onRead;
  const decoder = useRef<Promise<QrDecoder> | undefined>(undefined);
  const [quality, setQuality] = useState<QrGuidance>('ready');
  const current = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [modal, setModal] = useState(false);
  const [motionPaused, setMotionPaused] = useState(false);
  const [state, setState] = useState<'ready' | 'requesting' | 'scanning'>('ready');
  const [issue, setIssue] = useState<CameraIssue | null>(null);
  const [wrong, setWrong] = useState(false);
  const [slow, setSlow] = useState(false);
  const [detection, setDetection] = useState<QrDetection | null>(null);
  const close = () => {
    current.current?.abort();
    current.current = null;
    clearTimeout(timer.current);
  };
  const dismiss = () => {
    close();
    setModal(false);
    setStream(null);
    setState('ready');
  };
  useEffect(() => close, []);
  const open = () => {
    close();
    const abort = new AbortController();
    current.current = abort;
    // Keep this call in the tap itself: Safari retries require a user gesture.
    const permission = requestQrCamera(abort.signal);
    decoder.current = prepareQrDecoder(abort.signal);
    void decoder.current.catch(() => {});
    setQuality('ready');
    setState('requesting');
    setIssue(null);
    setWrong(false);
    setSlow(false);
    setDetection(null);
    const failed = (error: unknown) => {
      if (abort.signal.aborted) return;
      close();
      setIssue(cameraIssue(error));
      setState('ready');
    };
    setModal(true);
    void permission
      .then((acquired) => {
        if (!abort.signal.aborted) setStream(acquired);
      })
      .catch(failed);
  };
  useEffect(() => {
    const abort = current.current;
    if (!stream || !video.current || !abort || abort.signal.aborted) return;
    setState('scanning');
    timer.current = setTimeout(() => setSlow(true), 10000);
    void startQrScanner(video.current, {
      stream,
      decoder: decoder.current,
      qualityHints: true,
      onQuality: setQuality,
      signal: abort.signal,
      accepts: (raw) => {
        const valid = parseCitizenQr(raw) !== null;
        setWrong(!valid);
        if (valid) {
          clearTimeout(timer.current);
          setSlow(false);
        }
        return valid;
      },
      onResult: (raw) => {
        const person = parseCitizenQr(raw);
        if (person) {
          close();
          read.current(person);
        }
      },
      onDetection: setDetection,
      onError: (error) => {
        if (abort.signal.aborted) return;
        close();
        setStream(null);
        setIssue(cameraIssue(error));
        setState('ready');
      },
    });
  }, [stream]);
  return (
    <YStack flex={1} minHeight={0} gap="$md">
      <style>{`.scan-instruction-paused *{animation-play-state:paused!important}`}</style>
      <YStack gap="$xs">
        <XStack gap="$xs" alignItems="flex-end">
          <YStack flex={1} minWidth={0} className={motionPaused ? 'scan-instruction-paused' : undefined}>
            <CheckinStepIllustration scene="scan" />
          </YStack>
          <Button
            intent="ghost"
            flexShrink={0}
            iconOnly
            icon={motionPaused ? Play : Pause}
            aria-label={t(motionPaused ? 'Tiếp tục minh họa' : 'Tạm dừng minh họa')}
            aria-pressed={motionPaused}
            onPress={() => setMotionPaused((value) => !value)}
          />
        </XStack>
        <Text variant="caption" muted textAlign="center">
          {t('Ảnh xử lý trên máy, không tải lên.')}
        </Text>
      </YStack>
      <Text textAlign="center">{t('Đưa mặt có mã QR vào khung')}</Text>
      <YStack flex={1} minHeight={0} />
      <Button flexShrink={0} onPress={open} disabled={modal}>
        {t('Tôi hiểu rồi')}
      </Button>
      {modal && (
        <DesktopOverlay
          mode="dialog"
          title={t('Camera quét CCCD')}
          onClose={dismiss}
          showClose
          footer={
            <Button
              intent="ghost"
              onPress={() => {
                dismiss();
                onManual();
              }}
            >
              {t('Nhập thông tin bằng tay')}
            </Button>
          }
        >
          {state === 'requesting' && <Text role="status">{t('Đang chờ bạn cho phép camera…')}</Text>}
          {issue && (
            <YStack gap="$sm" role="status">
              <Text muted>{t(guidance[issue])}</Text>
              <Button onPress={open} disabled={state === 'requesting'}>
                {t('Thử lại camera')}
              </Button>
            </YStack>
          )}
          <YStack display={issue ? 'none' : 'flex'} gap="$md" aria-busy={state === 'requesting'}>
            <Text muted>{t('Đưa mặt có mã QR vào khung')}</Text>
            <CameraPreview
              videoRef={video}
              label={t('Camera quét CCCD')}
              detection={detection}
              maxHeight="clamp(96px, calc(90dvh - 210px), 480px)"
            />
            {!wrong && quality !== 'ready' && (
              <Text variant="caption" muted textAlign="center" role="status">
                {t(qualityGuidance[quality])}
              </Text>
            )}
            {wrong && (
              <Text variant="caption" muted textAlign="center" role="status">
                {t('Đây chưa phải QR căn cước. Hãy hướng camera vào QR trên thẻ.')}
              </Text>
            )}
            {slow && (
              <Text variant="caption" muted textAlign="center" role="status">
                {t('Nếu mã bị mờ, đưa thẻ ra xa một chút để camera lấy nét. Bạn luôn có thể nhập thông tin bằng tay.')}
              </Text>
            )}
          </YStack>
        </DesktopOverlay>
      )}
    </YStack>
  );
}
