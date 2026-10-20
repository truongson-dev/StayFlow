import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Modal, ScrollView } from 'react-native';
import { YStack } from 'tamagui';
import { AppToasts } from './toast';
import { useReducedMotion } from './use-reduced-motion';

export function BlockingDialogFrame({ title, children }: { title: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: 300, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [reduced, progress]);
  return (
    <Modal transparent animationType="none" statusBarTranslucent onRequestClose={() => undefined}>
      <AppToasts placement="top">
        <YStack flex={1} justifyContent="center" alignItems="center" padding={20} backgroundColor="rgba(20,37,52,0.53)">
          <Animated.View
            accessibilityViewIsModal
            accessibilityLabel={title}
            style={{
              width: '100%',
              maxWidth: 350,
              maxHeight: '100%',
              opacity: progress,
              transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
            }}
          >
            <YStack backgroundColor="$background" borderRadius={18} overflow="hidden" flexShrink={1}>
              <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 1 }}>
                {children}
              </ScrollView>
            </YStack>
          </Animated.View>
        </YStack>
      </AppToasts>
    </Modal>
  );
}
