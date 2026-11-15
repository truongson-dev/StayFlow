import { useEffect, useRef, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FormScrollView } from '../../shared/mobile-ui';
import { AuthenticationPageContext } from '../../pages/authentication';
import { useAppRuntime } from '../providers';
import { createAuthenticationController } from './authentication-controller';
import { useAppUpdateSurfaces } from './use-app-update-surfaces';
import { useKeyboardVisible } from '../../shared/lib';
import { rememberedEmail } from '../../shared/platform';

export function AuthenticationApp({ children }: PropsWithChildren) {
  const runtime = useAppRuntime();
  const keyboardVisible = useKeyboardVisible();
  const [controller] = useState(() => createAuthenticationController(runtime, undefined, rememberedEmail));
  const view = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const updates = useAppUpdateSurfaces(runtime.updates);
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    Keyboard.dismiss();
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [view.step]);
  useEffect(() => {
    controller.connect();
    const timer = setInterval(controller.tick, 1000);
    return () => {
      clearInterval(timer);
      controller.dispose();
    };
  }, [controller]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (view.step === 'sign-in' && !view.busy) return false;
      void controller.back();
      return true;
    });
    return () => subscription.remove();
  }, [controller, view.step, view.busy]);
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        // Credential and login-code fields already sit above the keyboard. Keep both login steps fixed so pressing the
        // keyboard action cannot trigger a second layout pass that slides the active field upward.
        enabled={
          view.step !== 'sign-in' && view.step !== 'verify-login' && (Platform.OS !== 'android' || keyboardVisible)
        }
      >
        <FormScrollView
          ref={scroll}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-start' }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          <AuthenticationPageContext.Provider
            value={{
              ...view,
              onField: controller.field,
              onRememberEmail: controller.rememberEmail,
              onSubmit: () => {
                void controller.submit();
              },
              onBack: () => {
                void controller.back();
              },
              onForgotPassword: controller.forgot,
              onResend: () => {
                void controller.resend();
              },
              updateFooter: updates.footer,
            }}
          >
            {children}
          </AuthenticationPageContext.Provider>
        </FormScrollView>
      </KeyboardAvoidingView>
      {updates.sheet}
    </SafeAreaView>
  );
}
