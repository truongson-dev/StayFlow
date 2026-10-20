import { useLayoutEffect, useRef, useState, type ReactNode, type ComponentRef } from 'react';
import { XStack, YStack } from 'tamagui';
import { useReducedMotion } from './use-reduced-motion';

type SwappingPanelsProps = {
  swapped: boolean;
  first: ReactNode;
  second: ReactNode;
};

/** Equal flex slots; Tamagui transforms exchange their visual positions. */
export function SwappingPanels({ swapped, first, second }: SwappingPanelsProps) {
  const container = useRef<ComponentRef<typeof XStack>>(null);
  const [width, setWidth] = useState(0);
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const element = container.current;
    if (!(element instanceof HTMLElement)) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    setWidth(element.clientWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const compact = width > 0 && width < 800;
  const gap = 64;
  const offset = swapped && !compact ? (width + gap) / 2 : 0;
  return (
    <XStack ref={container} width="100%" gap={compact ? 0 : gap} alignItems="center" justifyContent="center">
      <YStack
        flex={1}
        minWidth={0}
        display={compact ? 'none' : 'flex'}
        x={offset}
        transition={reduced || !width ? null : 'slow'}
        animateOnly={['transform']}
      >
        {first}
      </YStack>
      <YStack
        flex={1}
        minWidth={0}
        maxWidth={compact ? 480 : undefined}
        x={-offset}
        zIndex={1}
        transition={reduced || !width ? null : 'slow'}
        animateOnly={['transform']}
      >
        {second}
      </YStack>
    </XStack>
  );
}

export function PanelContent({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <YStack
      transition={reduced ? null : 'slow'}
      animateOnly={['opacity']}
      enterStyle={reduced ? undefined : { opacity: 0 }}
      opacity={1}
    >
      {children}
    </YStack>
  );
}
