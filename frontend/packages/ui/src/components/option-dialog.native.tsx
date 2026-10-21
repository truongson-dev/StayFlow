import { AppToasts as ToastScope } from './toast';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Modal, Platform, ScrollView, KeyboardAvoidingView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { XStack, YStack } from 'tamagui';
import { X } from '../icons';
import { designTokens } from '../design-tokens';
import { Button } from './button';
import { Text } from './typography';
import { useUiText } from '../i18n/use-ui-text';
import { keyboardRevealOffset } from './dialog-keyboard';
import { FormScrollHost } from './form-scroll-view.native';

/**
 * Android modal owns placement and focus isolation; children remain in flex flow and scroll, while [footer]
 * (the dialog's actions) stays pinned under them so a long form never hides its submit button. The shared 12 px card inset
 * lives inside the scroll area, not around it, so focus rings and controls that reach the edge are not clipped.
 * While the keyboard is open the scroll area keeps padding under its content equal to the footer and scrolls the
 * focused field, with the line after it, above the footer (R7-android-06).
 *
 * A caller that must act after the dialog is gone (open a camera, photo library or document picker) keeps it mounted,
 * hides it with [visible] and acts in [onDismissed]; `useDialogChoice` does that bookkeeping. iOS cannot present a
 * native sheet while the modal is still dismissing: the presentation is dropped and the picker's promise never settles.
 */
export function ContentDialog({
  title,
  closeLabel,
  onClose,
  children,
  footer,
  scrollResetKey,
  visible = true,
  onDismissed,
}: {
  title: string;
  closeLabel?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  scrollResetKey?: string | number;
  /** Hidden while false. A dialog that is rendered only while open leaves this at its default. */
  visible?: boolean;
  /** Runs once, after [visible] turned false and the dialog has finished closing. */
  onDismissed?: () => void;
}) {
  const t = useUiText();
  const wasVisible = useRef(visible);
  useEffect(() => {
    // iOS reports the end of the dismissal through Modal.onDismiss. Android has no such event; it removes the
    // dialog while committing visible={false}, so this effect already runs after it is gone.
    if (Platform.OS !== 'ios' && wasVisible.current && !visible) onDismissed?.();
    wasVisible.current = visible;
  }, [visible, onDismissed]);
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [scrollResetKey]);
  const content = useRef<View>(null);
  const viewport = useRef(0);
  const offset = useRef(0);
  const [footerHeight, setFooterHeight] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(() => Keyboard.isVisible());
  const reveal = useCallback(() => {
    const field = TextInput.State.currentlyFocusedInput();
    if (!field || !content.current || !Keyboard.isVisible()) return;
    // A field outside this dialog's content fails to measure against it and is left alone.
    field.measureLayout(
      content.current,
      (_left, top, _width, height) => {
        const next = keyboardRevealOffset({
          fieldTop: top,
          fieldHeight: height,
          margin: footerHeight,
          viewport: viewport.current,
          offset: offset.current,
        });
        if (next !== null) scroll.current?.scrollTo({ y: next, animated: true });
      },
      () => undefined,
    );
  }, [footerHeight]);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardOpen(true);
      requestAnimationFrame(reveal);
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [reveal]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismissed}>
      {/* A failed submit scrolls the first invalid field into view above the pinned footer. */}
      <FormScrollHost scroll={scroll} offset={offset} margin={footerHeight}>
        <ToastScope placement="top">
          {/* Padding keeps the dialog's own frame fixed; "height" resized it on every keyboard frame and made it shake. */}
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
            <YStack flex={1} backgroundColor="$shadowColor">
              <SafeAreaView style={{ flex: 1 }}>
                <YStack flex={1} padding={16} paddingHorizontal="$lg" justifyContent="center" alignItems="center">
                  <YStack
                    width="100%"
                    maxWidth={560}
                    maxHeight="100%"
                    borderRadius={12}
                    paddingVertical={12}
                    gap={8}
                    backgroundColor="$background"
                    accessibilityViewIsModal
                  >
                    <XStack gap={8} paddingHorizontal="$md" alignItems="center">
                      <Text flex={1} minWidth={0} accessibilityRole="header" fontSize={16} fontWeight="700">
                        {title}
                      </Text>
                      <Button
                        intent="ghost"
                        iconOnly
                        padding={0}
                        aria-label={closeLabel ?? t('Đóng')}
                        onPress={onClose}
                      >
                        <X size={18} color="$muted" />
                      </Button>
                    </XStack>
                    <ScrollView
                      ref={scroll}
                      style={{ flexGrow: 0, flexShrink: 1, minHeight: 0 }}
                      keyboardShouldPersistTaps="handled"
                      contentContainerStyle={{ paddingBottom: keyboardOpen ? footerHeight : 0 }}
                      scrollEventThrottle={100}
                      onScroll={(event) => {
                        offset.current = event.nativeEvent.contentOffset.y;
                      }}
                      onLayout={(event) => {
                        viewport.current = event.nativeEvent.layout.height;
                        // The keyboard shrinks the dialog after it opens; reveal again in the final space.
                        reveal();
                      }}
                    >
                      {/* The focused field is measured against this view to scroll it into sight. */}
                      <View ref={content} style={{ gap: 8, paddingHorizontal: designTokens.space.md }}>
                        {children}
                      </View>
                    </ScrollView>
                    {footer && (
                      <YStack
                        paddingHorizontal="$md"
                        onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
                      >
                        {footer}
                      </YStack>
                    )}
                  </YStack>
                </YStack>
              </SafeAreaView>
            </YStack>
          </KeyboardAvoidingView>
        </ToastScope>
      </FormScrollHost>
    </Modal>
  );
}

export { useDialogChoice } from './use-dialog-choice';
