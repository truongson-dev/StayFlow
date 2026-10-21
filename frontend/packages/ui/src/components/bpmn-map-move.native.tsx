import { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { Circle } from 'react-native-svg';
import { bpmnMoveFrames, bpmnMoveTiming, bpmnTokenRadius } from '../lib/bpmn-scene';
import type { BpmnMapMove } from './bpmn-map.types';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** One token in flight. SVG attributes cannot run on the native driver, so the route is interpolated in JS. */
export function BpmnMapMoveDot({
  move,
  color,
  ring,
  danger,
  onEnd,
}: {
  move: BpmnMapMove;
  color: string;
  ring: string;
  danger: string;
  onEnd?: (id: string) => void;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(move.points.length > 1 ? 1 : 0)).current;
  const ended = useRef(onEnd);
  useEffect(() => {
    ended.current = onEnd;
  }, [onEnd]);
  // The route belongs to the move id; a new array for the same move must not restart it.
  const frames = useMemo(() => bpmnMoveFrames(move.points), [move.id]);
  useEffect(() => {
    let current = true;
    let running: Animated.CompositeAnimation | null = null;
    const finish = () => {
      if (current) ended.current?.(move.id);
    };
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((still) => {
        if (!current) return;
        if (still || frames.length === 0) {
          finish();
          return;
        }
        const steps = [
          frames.length > 1
            ? Animated.timing(progress, {
                toValue: 1,
                duration: bpmnMoveTiming.hopMs * Math.max(1, move.hops),
                easing: Easing.inOut(Easing.ease),
                useNativeDriver: false,
              })
            : Animated.timing(opacity, { toValue: 1, duration: bpmnMoveTiming.fadeMs, useNativeDriver: false }),
        ];
        if (move.ending)
          steps.push(
            Animated.timing(opacity, {
              toValue: 0,
              duration: move.ending === 'cancelled' ? bpmnMoveTiming.cancelFadeMs : bpmnMoveTiming.fadeMs,
              useNativeDriver: false,
            }),
          );
        running = Animated.sequence(steps);
        running.start(finish);
      });
    return () => {
      current = false;
      running?.stop();
    };
  }, [move.id]);
  const first = frames[0];
  if (!first) return null;
  const along = (axis: 'x' | 'y') =>
    frames.length > 1
      ? progress.interpolate({
          inputRange: frames.map((frame) => frame.offset),
          outputRange: frames.map((frame) => frame[axis]),
        })
      : first[axis];
  return (
    <AnimatedCircle
      cx={along('x')}
      cy={along('y')}
      r={bpmnTokenRadius + 1}
      opacity={opacity}
      fill={color}
      stroke={move.ending === 'cancelled' ? danger : ring}
      strokeWidth={move.ending === 'cancelled' ? 2.5 : 1.5}
    />
  );
}
