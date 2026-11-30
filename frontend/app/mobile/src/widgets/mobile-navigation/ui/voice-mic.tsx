import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { Spinner, SvgAsset, YStack, useApplicationColor } from '../../../shared/mobile-ui';
import { useMobileText } from '../../../shared/lib';

const walkieTalkieMicXml = `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M8.25 7.5C8.25 4.74 10.49 2.5 13.25 2.5C16.01 2.5 18.25 4.74 18.25 7.5V13C18.25 15.76 16.01 18 13.25 18C10.49 18 8.25 15.76 8.25 13V7.5Z" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M5 12V13C5 17.56 8.69 21.25 13.25 21.25C17.81 21.25 21.5 17.56 21.5 13V12M13.25 21.25V25.5M10.25 25.5H16.25" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function liquidOrbXml(color: string, outerSurface: string, outerBorder: string) {
  return `<svg width="72" height="72" viewBox="0 0 72 72" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="36" cy="36" r="35.5" fill="${outerSurface}" stroke="${outerBorder}" stroke-width="1"/>
    <circle cx="36" cy="36" r="28" fill="${color}"/>
  </svg>`;
}

/** Only the native adapter reads microphone amplitude; this widget renders its feedback. */
export function VoiceMic({
  pressed,
  channelUiOpen,
  transmitting,
  starting,
  pending,
  getAudioLevel,
}: {
  pressed: boolean;
  channelUiOpen: boolean;
  transmitting: boolean;
  starting: boolean;
  pending: boolean;
  getAudioLevel?: () => Promise<number>;
}) {
  const { t } = useMobileText();
  const [reducedMotion, setReducedMotion] = useState(true);
  const talkActive = transmitting || starting;
  const scale = useRef(new Animated.Value(1)).current;
  const touchScale = useRef(new Animated.Value(1)).current;
  const selectionScale = useRef(new Animated.Value(channelUiOpen ? 1.04 : 1)).current;
  const rippleScale = useRef(new Animated.Value(0.86)).current;
  const rippleOpacity = useRef(new Animated.Value(0)).current;
  const pulseScale = useRef(new Animated.Value(0.9)).current;
  const pulseOpacity = useRef(new Animated.Value(0)).current;
  const primary = useApplicationColor('mobileVoiceButton');
  const success = useApplicationColor('mobileSuccessText');
  const outerSurface = useApplicationColor('surfaceWhiteThemed');
  const outerBorder = useApplicationColor('operationsBorderThemed');
  const shadowColor = useApplicationColor('operationsTextThemed');
  const orbColor = talkActive ? success : primary;
  const orbXml = liquidOrbXml(orbColor, outerSurface, outerBorder);

  useEffect(() => {
    let mounted = true;
    const update = (enabled: boolean) => mounted && setReducedMotion(enabled);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    const reset = () => {
      scale.stopAnimation();
      scale.setValue(1);
    };
    if (!transmitting || reducedMotion) reset();
    let reading = false;
    const timer =
      transmitting && !reducedMotion
        ? setInterval(() => {
            if (reading) return;
            reading = true;
            void (getAudioLevel?.() ?? Promise.resolve(0))
              .catch(() => 0)
              .then((value) => {
                if (disposed) return;
                const level = Math.max(0, Math.min(1, value));
                Animated.timing(scale, {
                  toValue: level > 0.015 ? 1 + Math.sqrt(level) * 0.05 : 1,
                  duration: 100,
                  useNativeDriver: true,
                }).start();
              })
              .finally(() => {
                reading = false;
              });
          }, 100)
        : undefined;
    return () => {
      disposed = true;
      if (timer) clearInterval(timer);
      reset();
    };
  }, [getAudioLevel, reducedMotion, scale, transmitting]);

  useEffect(() => {
    Animated.spring(selectionScale, {
      toValue: channelUiOpen ? 1.04 : 1,
      stiffness: 280,
      damping: 24,
      mass: 0.6,
      useNativeDriver: true,
    }).start();
  }, [channelUiOpen, selectionScale]);

  useEffect(() => {
    Animated.spring(touchScale, {
      toValue: pressed ? 0.91 : 1,
      stiffness: 420,
      damping: 24,
      mass: 0.55,
      useNativeDriver: true,
    }).start();
    if (!pressed || reducedMotion) return;
    rippleScale.setValue(0.86);
    rippleOpacity.setValue(0.28);
    Animated.parallel([
      Animated.timing(rippleScale, {
        toValue: 1.28,
        duration: 340,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
      Animated.timing(rippleOpacity, { toValue: 0, duration: 340, useNativeDriver: true }),
    ]).start();
  }, [pressed, reducedMotion, rippleOpacity, rippleScale, touchScale]);

  useEffect(() => {
    pulseScale.stopAnimation();
    pulseOpacity.stopAnimation();
    if (!transmitting || reducedMotion) {
      pulseScale.setValue(0.9);
      pulseOpacity.setValue(0);
      return;
    }
    const pulse = Animated.loop(
      Animated.parallel([
        Animated.timing(pulseScale, {
          toValue: 1.3,
          duration: 600,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(pulseOpacity, { toValue: 0.22, duration: 120, useNativeDriver: true }),
          Animated.timing(pulseOpacity, { toValue: 0, duration: 480, useNativeDriver: true }),
        ]),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseOpacity, pulseScale, reducedMotion, transmitting]);

  return (
    <YStack
      pointerEvents="none"
      width={72}
      height={72}
      borderRadius={36}
      backgroundColor="$surfaceWhiteThemed"
      borderWidth={1}
      borderColor="$operationsBorderThemed"
      alignItems="center"
      justifyContent="center"
      overflow="visible"
      shadowColor={shadowColor}
      shadowOpacity={0.14}
      shadowOffset={{ width: 0, height: 5 }}
      shadowRadius={12}
      elevation={4}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: 58,
          height: 58,
          borderRadius: 29,
          borderWidth: 2,
          borderColor: primary,
          opacity: rippleOpacity,
          transform: [{ scale: rippleScale }],
        }}
      />
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: 58,
          height: 58,
          borderRadius: 29,
          backgroundColor: success,
          opacity: pulseOpacity,
          transform: [{ scale: pulseScale }],
        }}
      />
      <Animated.View
        pointerEvents="none"
        style={{
          width: 72,
          height: 72,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: Animated.multiply(scale, Animated.multiply(touchScale, selectionScale)) }],
        }}
      >
        <SvgAsset
          asset={{
            xml: orbXml,
            uri: `data:image/svg+xml,${encodeURIComponent(orbXml)}`,
            width: 72,
            height: 72,
          }}
        />
        <YStack position="absolute" alignItems="center" justifyContent="center">
          {pending && !talkActive ? (
            <Spinner color="$surfaceWhite" accessibilityLabel={t('Đang chuẩn bị micro')} />
          ) : (
            <SvgAsset
              asset={{
                xml: walkieTalkieMicXml,
                uri: `data:image/svg+xml,${encodeURIComponent(walkieTalkieMicXml)}`,
                width: 28,
                height: 28,
              }}
            />
          )}
        </YStack>
      </Animated.View>
    </YStack>
  );
}
