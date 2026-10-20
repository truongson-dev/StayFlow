import { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { subscriptionLockedAsset } from '../assets/illustrations/subscription-locked';
import { pageNotFoundAsset } from '../assets/illustrations/page-not-found';
import { SvgAsset } from './svg-asset';
import { useReducedMotion } from './use-reduced-motion';

/** Native SVG transforms use the existing Animated driver; the final frame is the approved source artwork. */
export function GateArtwork({ kind }: { kind: 'subscription' | 'not-found' }) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(1)).current;
  const [frame, setFrame] = useState(1);
  useEffect(() => {
    if (reduced) {
      setFrame(1);
      return;
    }
    progress.setValue(0);
    const listener = progress.addListener(({ value }) => setFrame(value));
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 900,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
      progress.removeListener(listener);
    };
  }, [reduced, progress]);
  const source = kind === 'subscription' ? subscriptionLockedAsset : pageNotFoundAsset;
  const wave = Math.sin(frame * Math.PI * 6) * (1 - frame);
  const xml = source.xml
    .replace('id="gate-bell"', `id="gate-bell" transform="rotate(${wave * 7} 3941 745)"`)
    .replace('id="gate-lock"', `id="gate-lock" transform="translate(${wave * 1.4} 0)"`)
    .replace('id="gate-light"', `id="gate-light" opacity="${frame}"`)
    .replace(
      'id="gate-door"',
      `id="gate-door" transform="translate(142 40) scale(${1 + (1 - frame) * 0.06} 1) translate(-142 -40)"`,
    );
  return <SvgAsset asset={{ ...source, xml }} width="100%" />;
}
