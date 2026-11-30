import { ImageViewer } from '@di/ui/image-viewer.native';
import { useState } from 'react';
import { Image, Pressable, type ImageURISource } from 'react-native';
import { ToastNotice, Button, Spinner, Stack, useMediaLoadBudget } from '@di/ui';
import { useAppForeground, useMobileText } from '../../../shared/lib';

export function AttachmentImage({
  name,
  source,
  autoLoad = false,
  thumbnail = false,
}: {
  name: string;
  source: ImageURISource;
  autoLoad?: boolean;
  thumbnail?: boolean;
}) {
  const { t } = useMobileText();
  const foreground = useAppForeground();
  const [visible, setVisible] = useState(autoLoad);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [ratio, setRatio] = useState(1);
  const [expanded, setExpanded] = useState(false);
  // A real error and a load that never answers end the same way: the image goes, the failed state and its retry stay.
  function fail() {
    setVisible(false);
    setBusy(false);
    setError(true);
  }
  function show(next: boolean) {
    setVisible(next);
    setLoaded(false);
    setBusy(false);
    setError(false);
  }
  useMediaLoadBudget(!foreground || !visible || loaded, fail);
  return (
    <Stack gap={8}>
      {foreground && visible && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Mở ảnh {0}', name)}
          onPress={(event) => {
            event.stopPropagation();
            setExpanded(true);
          }}
        >
          <Image
            source={source}
            accessibilityLabel={name}
            resizeMode={thumbnail ? 'cover' : 'contain'}
            style={{
              width: '100%',
              aspectRatio: thumbnail ? 1 : ratio,
              maxHeight: thumbnail ? undefined : 440,
              borderRadius: thumbnail ? 8 : 0,
            }}
            onLoadStart={() => {
              setBusy(true);
              setError(false);
            }}
            onLoad={(event) => {
              const { width, height } = event.nativeEvent.source;
              if (width > 0 && height > 0) setRatio(width / height);
            }}
            onLoadEnd={() => {
              setBusy(false);
              setLoaded(true);
            }}
            onError={fail}
          />
        </Pressable>
      )}
      {autoLoad && busy && <Spinner accessibilityLabel={t('Đang tải ảnh')} />}
      {!autoLoad && (
        <Button intent="outline" onPress={() => show(!visible)}>
          {busy ? t('Hủy tải ảnh') : visible ? t('Ẩn ảnh') : t('Xem ảnh')}
        </Button>
      )}
      {error && (
        <Stack gap={8}>
          <ToastNotice tone="error">{t('Không tải được')}</ToastNotice>
          <Button intent="outline" onPress={() => show(true)}>
            {t('Thử lại')}
          </Button>
        </Stack>
      )}
      {foreground && expanded && <ImageViewer name={name} source={source} onClose={() => setExpanded(false)} />}
    </Stack>
  );
}
