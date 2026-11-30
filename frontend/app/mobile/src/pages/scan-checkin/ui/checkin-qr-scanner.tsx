import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutRectangle,
} from 'react-native';
import { ScrollView, SvgAsset, Text, YStack, useApplicationColor, type SvgAssetSource } from '@di/ui';
import { NativeQrCamera } from '../../../shared/platform';

/** Camera imagery stays visible through the scrim; the clear window is framed by four rounded corners. */
export function CheckinQrScanner({
  title,
  instruction,
  hint,
  active,
  onCode,
  notice,
}: {
  title: string;
  instruction: string;
  hint: string;
  active: boolean;
  onCode: (value: string) => void;
  notice?: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const cameraWidth = viewport.width || width;
  const cameraHeight = viewport.height || height;
  // The navigation surface rises into the camera viewport. Exclude that visual overlap so the whole scanner cluster
  // is centered in the area the user can actually see, not in the obscured layout bounds. The two flexible text
  // blocks around the frame share the remaining height equally, so no fixed shift is needed on any screen size.
  const navigationClearance = 48;
  const frameSize = Math.floor(Math.max(120, Math.min(cameraWidth - 64, cameraHeight * 0.48, 320)));
  const [canvas, setCanvas] = useState({ width: 0, height: 0 });
  const [frameLayout, setFrameLayout] = useState<LayoutRectangle | null>(null);
  const frameColor = useApplicationColor('surfaceWhiteLiteral');
  const progress = useRef(new Animated.Value(0)).current;
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    let current = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (current) setReducedMotion(value);
      })
      .catch(() => undefined);
    return () => {
      current = false;
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    if (!active || reducedMotion) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: 2400,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.delay(450),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [active, reducedMotion, progress]);
  const frame = useMemo<SvgAssetSource>(() => {
    const inset = 10;
    const radius = 24;
    const edge = frameSize - inset;
    const start = inset + radius;
    const end = edge - radius;
    const cornerStart = inset + 38;
    const cornerEnd = edge - 38;
    // Only four rounded corner marks: no closed border connects their edges.
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${frameSize}" height="${frameSize}" viewBox="0 0 ${frameSize} ${frameSize}">
      <path fill="none" stroke="${frameColor}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M${cornerStart} ${inset}H${start}A${radius} ${radius} 0 0 0 ${inset} ${start}V${cornerStart} M${cornerEnd} ${inset}H${end}A${radius} ${radius} 0 0 1 ${edge} ${start}V${cornerStart} M${edge} ${cornerEnd}V${end}A${radius} ${radius} 0 0 1 ${end} ${edge}H${cornerEnd} M${cornerStart} ${edge}H${start}A${radius} ${radius} 0 0 1 ${inset} ${end}V${cornerEnd}"/>
    </svg>`;
    return {
      xml,
      width: frameSize,
      height: frameSize,
      get uri() {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
      },
    };
  }, [frameSize, frameColor]);
  const scrim = useMemo<SvgAssetSource>(() => {
    const cutout = frameLayout ? roundedWindow(frameLayout) : '';
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">
      <path fill="#000" fill-opacity="0.6" fill-rule="evenodd" d="M0 0H${canvas.width}V${canvas.height}H0Z ${cutout}"/>
    </svg>`;
    return {
      xml,
      width: canvas.width,
      height: canvas.height,
      get uri() {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
      },
    };
  }, [canvas, frameLayout]);
  const beam = useMemo<SvgAssetSource>(() => {
    const beamWidth = frameSize - 72;
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${beamWidth}" height="18" viewBox="0 0 ${beamWidth} 18">
      <defs>
        <linearGradient id="sides" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="white" stop-opacity="0"/><stop offset="0.14" stop-color="white" stop-opacity="0.8"/>
          <stop offset="0.5" stop-color="white"/><stop offset="0.86" stop-color="white" stop-opacity="0.8"/><stop offset="1" stop-color="white" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="trail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${frameColor}" stop-opacity="0"/><stop offset="1" stop-color="${frameColor}" stop-opacity="0.12"/>
        </linearGradient>
        <mask id="soft"><rect width="${beamWidth}" height="18" fill="url(#sides)"/></mask>
      </defs>
      <g mask="url(#soft)"><rect width="${beamWidth}" height="18" fill="url(#trail)"/>
        <path d="M0 17.5H${beamWidth}" stroke="${frameColor}" stroke-opacity="0.8" stroke-width="1"/>
      </g>
    </svg>`;
    return {
      xml,
      width: beamWidth,
      height: 18,
      get uri() {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
      },
    };
  }, [frameSize, frameColor]);
  return (
    <YStack
      flex={1}
      minHeight={0}
      width="100%"
      onLayout={(event) => {
        const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
        setViewport((previous) =>
          previous.width === nextWidth && previous.height === nextHeight
            ? previous
            : { width: nextWidth, height: nextHeight },
        );
      }}
    >
      <NativeQrCamera active={active} onCode={onCode}>
        <ScrollView
          flex={1}
          contentContainerStyle={{ flexGrow: 1, minHeight: viewport.height }}
          showsVerticalScrollIndicator={false}
        >
          <YStack
            flexGrow={1}
            width="100%"
            minHeight={viewport.height}
            alignItems="center"
            paddingBottom={navigationClearance}
            onLayout={(event) => {
              const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
              setCanvas((previous) =>
                previous.width === nextWidth && previous.height === nextHeight
                  ? previous
                  : { width: nextWidth, height: nextHeight },
              );
            }}
          >
            {/* A single camera scrim prevents seams between top/side/bottom panels. */}
            <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, !canvas.width && styles.fallbackScrim]}>
              {canvas.width > 0 && canvas.height > 0 && (
                <SvgAsset asset={scrim} width={canvas.width} height={canvas.height} />
              )}
            </View>
            <YStack
              width="100%"
              maxWidth={420}
              alignSelf="center"
              flex={1}
              justifyContent="flex-end"
              paddingHorizontal={24}
              paddingTop={16}
              marginBottom={16}
              gap={8}
            >
              <Text
                role="heading"
                aria-level={2}
                fontSize={18}
                lineHeight={26}
                fontWeight="bold"
                textAlign="center"
                color="$surfaceWhiteLiteral"
              >
                {title}
              </Text>
              <Text fontSize={15} lineHeight={22} fontWeight="500" textAlign="center" color="$surfaceWhiteLiteral">
                {instruction}
              </Text>
            </YStack>
            <YStack
              width={frameSize}
              height={frameSize}
              alignSelf="center"
              flexShrink={0}
              pointerEvents="none"
              aria-hidden
              onLayout={(event) => {
                const { x, y, width: frameWidth, height: frameHeight } = event.nativeEvent.layout;
                setFrameLayout((previous) =>
                  previous?.x === x &&
                  previous.y === y &&
                  previous.width === frameWidth &&
                  previous.height === frameHeight
                    ? previous
                    : { x, y, width: frameWidth, height: frameHeight },
                );
              }}
            >
              <SvgAsset asset={frame} width={frameSize} height={frameSize} />
              {active && !reducedMotion && (
                // A moving beam is a visual overlay, so it must not consume space inside the viewfinder.
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.beam,
                    {
                      transform: [
                        { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [16, frameSize - 44] }) },
                      ],
                      opacity: progress.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 0.8, 0.8, 0] }),
                    },
                  ]}
                >
                  <SvgAsset asset={beam} width={frameSize - 72} height={18} />
                </Animated.View>
              )}
            </YStack>
            <YStack
              width="100%"
              maxWidth={420}
              alignSelf="center"
              flex={1}
              justifyContent="flex-start"
              paddingHorizontal={24}
              paddingBottom={16}
              marginTop={16}
              gap={12}
            >
              <Text fontSize={14} lineHeight={21} textAlign="center" color="$surfaceWhiteLiteral" opacity={0.85}>
                {hint}
              </Text>
              {notice}
            </YStack>
          </YStack>
        </ScrollView>
      </NativeQrCamera>
    </YStack>
  );
}

function roundedWindow(rect: LayoutRectangle): string {
  const inset = 10;
  const radius = 24;
  const left = rect.x + inset;
  const top = rect.y + inset;
  const right = rect.x + rect.width - inset;
  const bottom = rect.y + rect.height - inset;
  return `M${left + radius} ${top}H${right - radius}A${radius} ${radius} 0 0 1 ${right} ${top + radius}V${bottom - radius}A${radius} ${radius} 0 0 1 ${right - radius} ${bottom}H${left + radius}A${radius} ${radius} 0 0 1 ${left} ${bottom - radius}V${top + radius}A${radius} ${radius} 0 0 1 ${left + radius} ${top}Z`;
}

const styles = StyleSheet.create({
  fallbackScrim: { backgroundColor: 'rgba(0,0,0,0.6)' },
  beam: {
    position: 'absolute',
    top: 0,
    left: 36,
    right: 36,
    height: 18,
  },
});
