import type { ReactNode } from 'react';
import { Modal, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { YStack } from '../primitives';

/**
 * Native surface of a date picker: a modal sheet over the screen, so opening the calendar never pushes the form
 * below it. Pressing the scrim closes it; the back button goes back a step of its content first (`onBack`) and
 * closes only from the first one. Web uses a top-layer popover (`picker-popover.tsx`).
 */
export function PickerPopover({
  open,
  label,
  onDismiss,
  onBack,
  children,
}: {
  open: boolean;
  anchor: { current: unknown };
  label: string;
  surfaceTone?: 'default' | 'white';
  onDismiss: () => void;
  onBack?: () => boolean;
  children: ReactNode;
}) {
  const backgroundColor = '$surfaceWhiteThemed';
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!onBack?.()) onDismiss();
      }}
    >
      <YStack flex={1} backgroundColor="$shadowColor">
        <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={label} onPress={onDismiss} />
        <YStack
          backgroundColor={backgroundColor}
          borderTopLeftRadius={16}
          borderTopRightRadius={16}
          overflow="hidden"
          accessibilityViewIsModal
          aria-label={label}
        >
          <SafeAreaView edges={['bottom']}>
            <YStack padding={16} gap={12} backgroundColor={backgroundColor}>
              {children}
            </YStack>
          </SafeAreaView>
        </YStack>
      </YStack>
    </Modal>
  );
}
