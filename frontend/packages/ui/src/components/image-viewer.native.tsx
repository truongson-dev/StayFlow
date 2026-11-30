import { AppToasts as ToastScope, ToastNotice } from './toast';
import { useMemo, useRef, useState } from 'react';
import { Image, Modal, PanResponder, type GestureResponderEvent, type ImageURISource } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { YStack as Stack, XStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { useUiText } from '../i18n/use-ui-text';

type Transform = { scale: number; x: number; y: number };
const initialTransform: Transform = { scale: 1, x: 0, y: 0 };

function touchPosition(event: GestureResponderEvent) {
  const [first, second] = event.nativeEvent.touches;
  if (!first) return null;
  return {
    count: second ? 2 : 1,
    x: second ? (first.pageX + second.pageX) / 2 : first.pageX,
    y: second ? (first.pageY + second.pageY) / 2 : first.pageY,
    distance: second ? Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY) : 0,
  };
}

export function ImageViewer({ name, source, onClose }: { name: string; source: ImageURISource; onClose: () => void }) {
  const t = useUiText();
  const [transform, setTransform] = useState(initialTransform);
  const current = useRef(initialTransform);
  const gesture = useRef<ReturnType<typeof touchPosition>>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ratio, setRatio] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const fittedWidth = Math.min(size.width, size.height * ratio);
  const fittedHeight = fittedWidth / ratio;

  const update = (next: Transform) => {
    const scale = Math.max(1, Math.min(4, next.scale));
    const maxX = Math.max(0, (fittedWidth * scale - size.width) / 2);
    const maxY = Math.max(0, (fittedHeight * scale - size.height) / 2);
    const bounded = { scale, x: Math.max(-maxX, Math.min(maxX, next.x)), y: Math.max(-maxY, Math.min(maxY, next.y)) };
    current.current = bounded;
    setTransform(bounded);
  };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          gesture.current = touchPosition(event);
        },
        onPanResponderMove: (event) => {
          const next = touchPosition(event);
          const previous = gesture.current;
          if (next && previous && next.count === previous.count) {
            const scale =
              next.count === 2 && previous.distance > 0
                ? (current.current.scale * next.distance) / previous.distance
                : current.current.scale;
            update({ scale, x: current.current.x + next.x - previous.x, y: current.current.y + next.y - previous.y });
          }
          gesture.current = next;
        },
        onPanResponderEnd: (event) => {
          gesture.current = touchPosition(event);
        },
        onPanResponderRelease: () => {
          gesture.current = null;
        },
        onPanResponderTerminate: () => {
          gesture.current = null;
        },
      }),
    [fittedWidth, fittedHeight, size.width, size.height],
  );

  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <ToastScope placement="top">
        <Stack flex={1} backgroundColor="$background">
          <SafeAreaView style={{ flex: 1 }}>
            <XStack padding={16} gap={8} alignItems="center">
              <Text flex={1} numberOfLines={1}>
                {name}
              </Text>
              <Button intent="outline" onPress={onClose} accessibilityLabel={t('Đóng ảnh')}>
                {t('Đóng')}
              </Button>
            </XStack>
            <Stack
              flex={1}
              overflow="hidden"
              alignItems="center"
              justifyContent="center"
              onLayout={(event) => {
                setSize(event.nativeEvent.layout);
                current.current = initialTransform;
                setTransform(initialTransform);
              }}
              {...responder.panHandlers}
            >
              <Image
                source={source}
                accessibilityLabel={name}
                resizeMode="contain"
                style={{
                  width: fittedWidth,
                  height: fittedHeight,
                  transform: [{ translateX: transform.x }, { translateY: transform.y }, { scale: transform.scale }],
                }}
                onLoadStart={() => {
                  setBusy(true);
                  setError(false);
                }}
                onLoad={(event) => {
                  const { width, height } = event.nativeEvent.source;
                  if (width > 0 && height > 0) setRatio(width / height);
                }}
                onLoadEnd={() => setBusy(false)}
                onError={() => {
                  setError(true);
                  setBusy(false);
                }}
              />
            </Stack>
            {busy && <Text paddingHorizontal={16}>{t('Đang tải ảnh…')}</Text>}
            {error && <ToastNotice>{t('Không thể hiển thị ảnh này.')}</ToastNotice>}
            <XStack padding={16} gap={8} justifyContent="center" flexWrap="wrap">
              <Button
                intent="outline"
                accessibilityLabel={t('Thu nhỏ ảnh')}
                disabled={transform.scale <= 1}
                onPress={() => update({ ...current.current, scale: current.current.scale - 0.5 })}
              >
                −
              </Button>
              <Button
                intent="outline"
                accessibilityLabel={t('Đặt lại kích thước ảnh')}
                onPress={() => update(initialTransform)}
              >
                {Math.round(transform.scale * 100)}%
              </Button>
              <Button
                intent="outline"
                accessibilityLabel={t('Phóng to ảnh')}
                disabled={transform.scale >= 4}
                onPress={() => update({ ...current.current, scale: current.current.scale + 0.5 })}
              >
                +
              </Button>
            </XStack>
          </SafeAreaView>
        </Stack>
      </ToastScope>
    </Modal>
  );
}
