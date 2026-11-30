import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, Mask, Rect } from 'react-native-svg';
import { YStack, useTheme } from 'tamagui';
import { useOnboardingReveal, useOnboardingTargets } from './onboarding-context';
import { OnboardingContent } from './onboarding-content';
import { settleGuideTarget, type GuideTargetProbe } from './onboarding-target';
import {
  guideCardMargin,
  guideCardMaxHeight,
  placeGuideCard,
  type GuideBox,
  type GuideViewport,
  type OnboardingGuideProps,
} from './onboarding-types';

/** A read that never answers (the target left the screen meanwhile) counts as "not there". */
const measureBudgetMs = 500;
const fadeInMs = 180;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The target's rectangle in the guide's own coordinates: both views are read in the window and the guide's origin is
 * taken off the target's. `origin` is where the guide starts in the window.
 */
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

/**
 * The native card stays in flex flow, at the bottom of the screen, or at the top when the target lies in the lower
 * half. Only the measured spotlight is a viewport overlay. The card never slides: when its place changes it fades in
 * at the new place, and the target is first scrolled clear of the card and the system bars.
 */
export function OnboardingGuide(props: OnboardingGuideProps) {
  const targets = useOnboardingTargets();
  const reveal = useOnboardingReveal();
  const screen = useWindowDimensions();
  const theme = useTheme();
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
  // A step with a target waits for its measurement; the welcome has none and is placed at once.
  const box = targetId === undefined ? null : measured?.id === targetId ? measured.box : undefined;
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
  // Reserve the maximum card height while scrolling. Its later cap must not trigger another scroll/measure loop.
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
      // The band is in the guide's coordinates; the scroll owner works in window coordinates.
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
  // The card is hidden while its place is unknown and fades in when the place (target or slot) changes.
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
                  rx={12}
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
              rx={12}
              fill="none"
              stroke={theme.primary?.val}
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
              style={{ opacity: shown !== null && shown === layoutKey ? fade : 0, maxHeight, overflow: 'hidden' }}
            >
              <YStack backgroundColor="$background" borderRadius={16} overflow="hidden" accessibilityViewIsModal>
                <OnboardingContent
                  {...props}
                  compact
                  step={step}
                  position={position ?? -1}
                  count={props.steps.length}
                  maxHeight={maxHeight}
                />
              </YStack>
            </Animated.View>
          </View>
        </SafeAreaView>
      </YStack>
    </Modal>
  );
}
