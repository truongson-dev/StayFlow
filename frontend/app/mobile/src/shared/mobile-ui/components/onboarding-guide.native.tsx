/* eslint-disable architecture/boundaries */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, Mask, Rect, Path } from 'react-native-svg';
import { YStack, useApplicationColor } from '@di/ui';
import {
  useOnboardingReveal,
  useOnboardingTargets,
} from '../../../../../../packages/ui/src/components/onboarding-context';
import { OnboardingContent } from '../../../../../../packages/ui/src/components/onboarding-content';
import {
  settleGuideTarget,
  type GuideTargetProbe,
} from '../../../../../../packages/ui/src/components/onboarding-target';
import {
  guideCardMargin,
  guideCardMaxHeight,
  placeGuideCard,
  type GuideBox,
  type GuideViewport,
  type OnboardingGuideProps,
} from '../../../../../../packages/ui/src/components/onboarding-types';

/** A read that never answers (the target left the screen meanwhile) counts as "not there". */
const measureBudgetMs = 500;
const fadeInMs = 180;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function measureTarget(stage: View, target: View): Promise<{ box: GuideBox; origin: { x: number; y: number } } | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), measureBudgetMs);
    const done = (read: { box: GuideBox; origin: { x: number; y: number } } | null) => {
      clearTimeout(timer);
      resolve(read);
    };
    try {
      stage.measureInWindow((originX, originY) =>
        target.measureInWindow((x, y, width, height) =>
          done({ box: { x: x - originX, y: y - originY, width, height }, origin: { x: originX, y: originY } }),
        ),
      );
    } catch {
      done(null);
    }
  });
}

export function OnboardingGuide(props: OnboardingGuideProps) {
  const targets = useOnboardingTargets();
  const reveal = useOnboardingReveal();
  const screen = useWindowDimensions();
  const primaryColor = useApplicationColor('mobileActionLink');
  const cardBg = useApplicationColor('surfaceWhiteThemed');
  const [reduceMotion, setReduceMotion] = useState(true);
  const [stage, setStage] = useState<{ width: number; height: number } | null>(null);
  const [safeFrame, setSafeFrame] = useState<{ y: number; height: number } | null>(null);
  const [cardHeight, setCardHeight] = useState<number | null>(null);
  const [measured, setMeasured] = useState<{ id: string; box: GuideBox | null } | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [visibleCard, setVisibleCard] = useState<string | null>(null);
  const stageView = useRef<View>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const position = props.position === null ? null : Math.min(props.position, props.steps.length - 1);
  const step = position === null || position < 0 ? undefined : props.steps[position];
  const visible = props.position !== null;
  const targetId = step ? (step.targetId ?? step.id) : undefined;
  const width = stage?.width ?? screen.width;
  const height = stage?.height ?? screen.height;
  const viewport = useMemo<GuideViewport | null>(
    () => (safeFrame ? { width, height, top: safeFrame.y, bottom: height - safeFrame.y - safeFrame.height } : null),
    [width, height, safeFrame],
  );

  // Spotlight ô vuông 58x58 bo góc rx={12} quanh icon ở thanh điều hướng
  const rawBox = targetId === undefined ? null : measured?.id === targetId ? measured.box : undefined;
  const isBottomNav =
    targetId !== undefined &&
    [
      'mobile:home',
      'mobile:management',
      'mobile:tasks',
      'mobile:voice',
      'mobile:notifications',
      'mobile:settings',
    ].includes(targetId);
  const spotlightSize = targetId === 'mobile:voice' ? 68 : 58;
  const box =
    rawBox && isBottomNav
      ? {
          x: rawBox.x + Math.max(0, (rawBox.width - spotlightSize) / 2),
          y: rawBox.y + (targetId === 'mobile:voice' ? 6 : 24),
          width: spotlightSize,
          height: spotlightSize,
        }
      : rawBox;

  const layout =
    viewport && cardHeight !== null && box !== undefined
      ? placeGuideCard(box, viewport, guideCardMaxHeight(height))
      : null;
  const layoutKey = layout ? `${targetId ?? 'welcome'}|${layout.slot}` : null;

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(
      (value) => {
        if (active) setReduceMotion(value);
      },
      () => undefined,
    );
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (visible) return;
    setMeasured(null);
    setShown(null);
    setVisibleCard(null);
  }, [visible]);

  useEffect(() => {
    if (!visible || targetId === undefined || !viewport) return;
    const host = stageView.current;
    const node = targets.get(targetId) as View | undefined;
    let origin = { x: 0, y: 0 };
    const probe: GuideTargetProbe = {
      measure: async () => {
        const read = host && node ? await measureTarget(host, node) : null;
        if (read) origin = read.origin;
        return read?.box ?? null;
      },
      reveal: (band) => reveal(targetId, { top: band.top + origin.y, bottom: band.bottom + origin.y }),
      wait,
    };
    let active = true;
    void settleGuideTarget(probe, viewport, guideCardMaxHeight(viewport.height)).then((box) => {
      if (active) setMeasured({ id: targetId, box });
    });
    return () => {
      active = false;
    };
  }, [visible, targetId, viewport, targets, reveal]);

  useEffect(() => {
    if (layoutKey === null || shown === layoutKey) return;
    fade.setValue(0);
    setVisibleCard(null);
    setShown(layoutKey);
  }, [layoutKey, shown, fade]);

  useEffect(() => {
    if (shown === null) return;
    if (reduceMotion) {
      fade.setValue(1);
      setVisibleCard(shown);
      return;
    }
    const motion = Animated.timing(fade, { toValue: 1, duration: fadeInMs, useNativeDriver: true });
    motion.start(({ finished }) => {
      if (finished) setVisibleCard(shown);
    });
    return () => motion.stop();
  }, [shown, reduceMotion, fade]);

  const onStageLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStage((previous) => (previous?.width === width && previous.height === height ? previous : { width, height }));
  };
  const onSafeFrameLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setSafeFrame((previous) => (previous?.y === y && previous.height === height ? previous : { y, height }));
  };
  const onCardLayout = (event: LayoutChangeEvent) => {
    const height = Math.ceil(event.nativeEvent.layout.height);
    setCardHeight((previous) => (previous === height ? previous : height));
  };

  const spotlight = layout?.spotlight ?? null;
  const maxHeight = layout?.maxHeight ?? guideCardMaxHeight(height);
  const effectiveCardHeight = cardHeight ?? 180;
  const safeTop = safeFrame?.y ?? 48;
  const safeBottom = Math.max(20, height - safeTop - (safeFrame?.height ?? height - 84));

  // Dịch chuyển card nằm sát ngay phía trên mục tiêu (cách 14px)
  let cardMarginTop: number | undefined;
  let cardMarginBottom: number | undefined;

  if (spotlight && layout) {
    if (layout.slot === 'top') {
      const availableTop = safeTop + guideCardMargin;
      const idealCardTop = spotlight.y - 14 - effectiveCardHeight;
      const offset = Math.max(0, idealCardTop - availableTop);
      if (offset > 0) cardMarginTop = offset;
    } else {
      const naturalCardTop = height - safeBottom - guideCardMargin - effectiveCardHeight;
      const idealCardTop = spotlight.y + spotlight.height + 14;
      const offset = Math.max(0, naturalCardTop - idealCardTop);
      if (offset > 0) cardMarginBottom = offset;
    }
  }

  // Tọa độ ngang của mũi tên tính toán động dựa vào tâm spotlight
  const targetCenterX = spotlight ? spotlight.x + spotlight.width / 2 : width / 2;
  const cardWidth = width - 2 * guideCardMargin;
  const triangleLeft = Math.max(16, Math.min(cardWidth - 20 - 16, targetCenterX - guideCardMargin - 10));

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={props.onPause ?? props.onSkip}
    >
      <YStack ref={stageView} flex={1} onLayout={onStageLayout} collapsable={false}>
        <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
          <Defs>
            <Mask id="guide-hole">
              <Rect width={width} height={height} fill="white" />
              {spotlight && (
                <Rect
                  x={spotlight.x}
                  y={spotlight.y}
                  width={spotlight.width}
                  height={spotlight.height}
                  rx={isBottomNav ? 12 : 16}
                  fill="black"
                />
              )}
            </Mask>
          </Defs>
          <Rect width={width} height={height} fill="rgba(15,23,42,0.44)" mask="url(#guide-hole)" />
          {spotlight && (
            <Rect
              x={spotlight.x}
              y={spotlight.y}
              width={spotlight.width}
              height={spotlight.height}
              rx={isBottomNav ? 12 : 16}
              fill="none"
              stroke={primaryColor}
              strokeWidth={2}
            />
          )}
        </Svg>
        <SafeAreaView style={{ flex: 1 }}>
          <View
            onLayout={onSafeFrameLayout}
            style={{
              flex: 1,
              padding: guideCardMargin,
              justifyContent: layout?.slot === 'top' ? 'flex-start' : 'flex-end',
            }}
          >
            <Animated.View
              pointerEvents={visible && visibleCard !== null && visibleCard === layoutKey ? 'auto' : 'none'}
              onLayout={onCardLayout}
              style={{
                opacity: shown !== null && shown === layoutKey ? fade : 0,
                maxHeight,
                overflow: 'hidden',
                ...(shown !== null && shown === layoutKey && cardMarginTop !== undefined
                  ? { marginTop: cardMarginTop }
                  : {}),
                ...(shown !== null && shown === layoutKey && cardMarginBottom !== undefined
                  ? { marginBottom: cardMarginBottom }
                  : {}),
              }}
            >
              {/* Mũi tên chỉ lên khi mục tiêu ở phía trên */}
              {spotlight && layout?.slot === 'bottom' && (
                <YStack marginLeft={triangleLeft} marginBottom={-1} zIndex={10}>
                  <Svg width={20} height={10} viewBox="0 0 20 10">
                    <Path d="M 0 10 L 8.5 1.5 Q 10 0 11.5 1.5 L 20 10 Z" fill={cardBg} />
                  </Svg>
                </YStack>
              )}
              <YStack
                backgroundColor="$background"
                borderRadius={16}
                overflow="hidden"
                accessibilityViewIsModal
                shadowColor="#000000"
                shadowOpacity={0.15}
                shadowOffset={{ width: 0, height: 4 }}
                shadowRadius={12}
                elevation={8}
              >
                <OnboardingContent
                  {...props}
                  compact
                  step={step}
                  position={position ?? -1}
                  count={props.steps.length}
                  maxHeight={maxHeight}
                />
              </YStack>
              {/* Mũi tên chỉ xuống khi mục tiêu ở phía dưới */}
              {spotlight && layout?.slot === 'top' && (
                <YStack marginLeft={triangleLeft} marginTop={-1} zIndex={10}>
                  <Svg width={20} height={10} viewBox="0 0 20 10">
                    <Path d="M 0 0 L 8.5 8.5 Q 10 10 11.5 8.5 L 20 0 Z" fill={cardBg} />
                  </Svg>
                </YStack>
              )}
            </Animated.View>
          </View>
        </SafeAreaView>
      </YStack>
    </Modal>
  );
}
