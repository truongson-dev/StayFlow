import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { SvgAsset, diidCompanyAsset, type SvgAssetSource } from '@di/ui';

const ARROW_LENGTH = 560;
const brandGradient = `
  <linearGradient id="launch-brand" x1="0" y1="0" x2="100%" y2="100%">
    <stop offset="0" stop-color="#3099bc"/>
    <stop offset="1" stop-color="#0c5269"/>
  </linearGradient>`;
const trailGradient = `
  <linearGradient id="launch-trail" gradientUnits="userSpaceOnUse" x1="-24" y1="290" x2="406" y2="187">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
    <stop offset="0.24" stop-color="#ffffff"/>
    <stop offset="0.48" stop-color="#8ddde2"/>
    <stop offset="0.72" stop-color="#1593a5"/>
    <stop offset="1" stop-color="#0c5269"/>
  </linearGradient>`;
const companyMarkXml = diidCompanyAsset.xml
  .replace(/<defs>[\s\S]*?<\/defs>/, `<defs>${brandGradient}</defs>`)
  .replace('<path fill="url(#diid-background)" d="M0 0H512V512H0Z"/>', '')
  .replace('<path fill="#fff"', '<g transform="translate(56.32 56.32) scale(0.78)"><path fill="url(#launch-brand)"')
  .replace('</svg>', '</g></svg>');
const companyMarkAsset: SvgAssetSource = { ...diidCompanyAsset, xml: companyMarkXml };

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

function segment(value: number, start: number, end: number) {
  return clamp((value - start) / (end - start));
}

function easeOut(value: number) {
  return 1 - Math.pow(1 - value, 3);
}

function smoothStep(value: number) {
  return value * value * (3 - 2 * value);
}

export function brandLaunchFrame(progress: number, reducedMotion = false) {
  const value = clamp(progress);
  if (reducedMotion)
    return {
      arrowProgress: 0,
      arrowOpacity: 0,
      logoOpacity: 1,
      logoScale: 1,
      screenOpacity: 1 - easeOut(segment(value, 0.45, 1)),
    };
  const arrowProgress = 0.06 + smoothStep(segment(value, 0, 0.6)) * 0.94;
  const logoFocus = easeOut(segment(value, 0.5, 0.74));
  return {
    arrowProgress,
    arrowOpacity: 1 - easeOut(segment(value, 0.68, 0.8)),
    logoOpacity: easeOut(segment(value, 0.48, 0.7)),
    logoScale: 0.82 + logoFocus * 0.18,
    screenOpacity: 1 - easeOut(segment(value, 0.9, 1)),
  };
}

function arrowAsset(progress: number, opacity: number): SvgAssetSource {
  const offset = Math.round(ARROW_LENGTH * (1 - progress));
  const headOpacity = segment(progress, 0.78, 0.96) * opacity;
  const path =
    'M-24 290 C72 290 140 290 187 290 C208 279 224 251 237 240 C247 231 262 237 267 244 C277 259 287 279 300 283 C319 287 348 259 369 232 C384 213 393 200 403 189';
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>${brandGradient}${trailGradient}</defs>
    <path d="${path}" fill="none" stroke="url(#launch-trail)" stroke-opacity="${0.3 * opacity}" stroke-width="28" stroke-linecap="round" stroke-dasharray="${ARROW_LENGTH}" stroke-dashoffset="${offset}"/>
    <path d="${path}" fill="none" stroke="url(#launch-trail)" stroke-opacity="${opacity}" stroke-width="18" stroke-linecap="round" stroke-dasharray="${ARROW_LENGTH}" stroke-dashoffset="${offset}"/>
    <path d="M414 181 L379 192 L400 217 Z" fill="#0c5269" fill-opacity="${headOpacity}"/>
  </svg>`;
  return {
    xml,
    width: 512,
    height: 512,
    get uri() {
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    },
  };
}

export function BrandLaunch({ onFinished }: { onFinished(): void }) {
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const [progress, setProgress] = useState(0);
  const animationProgress = useRef(new Animated.Value(0)).current;
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    let active = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReducedMotion(value);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reducedMotion === null) return;
    animationProgress.setValue(0);
    setProgress(0);
    const listener = animationProgress.addListener(({ value }) => setProgress(value));
    const animation = Animated.timing(animationProgress, {
      toValue: 1,
      duration: reducedMotion ? 480 : 2100,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start(({ finished }) => {
      if (finished) onFinishedRef.current();
    });
    return () => {
      animation.stop();
      animationProgress.removeListener(listener);
    };
  }, [animationProgress, reducedMotion]);

  const frame = brandLaunchFrame(progress, reducedMotion ?? true);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="StayFlow"
      style={[styles.screen, { opacity: frame.screenOpacity }]}
    >
      {reducedMotion !== null && (
        <View style={styles.mark}>
          <View style={[styles.layer, { opacity: frame.logoOpacity, transform: [{ scale: frame.logoScale }] }]}>
            <SvgAsset asset={companyMarkAsset} width="100%" />
          </View>
          <View style={styles.layer}>
            <SvgAsset asset={arrowAsset(frame.arrowProgress, frame.arrowOpacity)} width="100%" />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    zIndex: 100,
  },
  mark: {
    aspectRatio: 1,
    maxWidth: 512,
    width: '100%',
  },
  layer: {
    ...StyleSheet.absoluteFillObject,
  },
});
