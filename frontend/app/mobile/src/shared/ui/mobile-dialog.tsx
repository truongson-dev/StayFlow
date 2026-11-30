import { ToastScope, XStack, YStack, X, designTokens, Button, Text, useUiText } from '@di/ui';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  KeyboardAvoidingView,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context/src/SafeAreaView';
import { FormScrollHost } from '@di/ui/form-scroll-view.native';

/**
 * Mobile-only title weight and optional assignment header; the shared native keyboard/footer behavior is retained.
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
export function MobileDialog({
  title,
  subtitle,
  appearance = 'default',
  closeLabel,
  onClose,
  children,
  footer,
  scrollResetKey,
  visible = true,
  onDismissed,
}: {
  title: string;
  subtitle?: string;
  appearance?: 'default' | 'assignment' | 'completion';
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
  const { height: screenHeight } = useWindowDimensions();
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
                    flexShrink={1}
                    overflow="hidden"
                    borderRadius={appearance !== 'default' ? 20 : 12}
                    paddingVertical={appearance !== 'default' ? 16 : 12}
                    gap={appearance !== 'default' ? 16 : 8}
                    backgroundColor="$surfaceWhiteThemed"
                    accessibilityViewIsModal
                  >
                    <XStack
                      gap={8}
                      paddingHorizontal="$md"
                      alignItems={subtitle ? 'flex-start' : 'center'}
                      flexShrink={0}
                    >
                      <YStack flex={1} minWidth={0} gap={4}>
                        <Text
                          accessibilityRole="header"
                          fontSize={appearance === 'completion' ? 18 : appearance === 'assignment' ? 17 : 16}
                          lineHeight={appearance !== 'default' ? 24 : undefined}
                          fontWeight="bold"
                        >
                          {title}
                        </Text>
                        {subtitle && (
                          <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                            {subtitle}
                          </Text>
                        )}
                      </YStack>
                      <Button
                        intent="ghost"
                        iconOnly
                        padding={0}
                        {...(appearance !== 'default'
                          ? {
                              height: 36,
                              minHeight: 36,
                              width: 36,
                              minWidth: 36,
                              borderRadius: '$circle',
                              backgroundColor: '$surfaceWhiteThemed',
                            }
                          : {})}
                        aria-label={closeLabel ?? t('Đóng')}
                        onPress={onClose}
                      >
                        <X size={18} color="$muted" />
                      </Button>
                    </XStack>
                    <ScrollView
                      ref={scroll}
                      style={{
                        flexGrow: 0,
                        flexShrink: 1,
                        minHeight: 0,
                        maxHeight: screenHeight > 0 ? screenHeight - 160 - footerHeight : undefined,
                      }}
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
                        flexShrink={0}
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

function keyboardRevealOffset({
  fieldTop,
  fieldHeight,
  margin,
  viewport,
  offset,
}: {
  fieldTop: number;
  fieldHeight: number;
  margin: number;
  viewport: number;
  offset: number;
}): number | null {
  if (viewport <= 0) return null;
  const wanted = Math.max(0, Math.min(fieldTop, fieldTop + fieldHeight + margin - viewport));
  if (fieldTop >= offset && fieldTop + fieldHeight + margin <= offset + viewport) return null;
  return Math.abs(wanted - offset) < 1 ? null : wanted;
}
