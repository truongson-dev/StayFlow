import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Keyboard } from 'react-native';

export type ChannelPicker = ReturnType<typeof useChannelPicker>;

/** The channel drawer the navbar opens: its visibility, the slide-in and the drag-to-dismiss gesture. */
export function useChannelPicker() {
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const translateY = useRef(new Animated.Value(600)).current;
  useEffect(() => {
    if (!open) return;
    const animation = Animated.timing(translateY, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [translateY, open]);
  function show() {
    Keyboard.dismiss();
    setError(null);
    translateY.setValue(600);
    setOpen(true);
  }
  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    show();
  }
  const move = useCallback((distance: number) => translateY.setValue(Math.max(0, distance)), [translateY]);
  const release = useCallback(
    (distance: number, velocity: number) => {
      if (distance > 110 || (distance > 48 && velocity > 0.45)) {
        Animated.timing(translateY, {
          toValue: 600,
          duration: 180,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setOpen(false);
        });
        return;
      }
      Animated.spring(translateY, {
        toValue: 0,
        speed: 20,
        bounciness: 0,
        useNativeDriver: true,
      }).start();
    },
    [translateY],
  );
  return { error, setError, open, setOpen, translateY, show, toggle, move, release };
}
