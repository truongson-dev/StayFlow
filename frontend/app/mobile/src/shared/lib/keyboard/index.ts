import { useEffect, useState } from 'react';
import { Keyboard, Platform, type KeyboardEvent } from 'react-native';

export const dismissKeyboard = () => Keyboard.dismiss();

/** Live keyboard visibility and covered screen height, synchronized with the native transition on iOS. */
export function useKeyboardLayout() {
  const [layout, setLayout] = useState(() => {
    const visible = Keyboard.isVisible();
    return { visible, inset: visible ? (Keyboard.metrics()?.height ?? 0) : 0 };
  });
  useEffect(() => {
    const transition = (event: KeyboardEvent, next: boolean) => {
      // Android only reports the final keyboard frame. Scheduling another layout animation there causes the form to
      // move a second time after the IME has already settled; iOS reports the upcoming frame and can stay synchronized.
      if (Platform.OS === 'ios') Keyboard.scheduleLayoutAnimation(event);
      setLayout({ visible: next, inset: next ? Math.max(0, event.endCoordinates.height) : 0 });
    };
    // iOS announces the keyboard before it moves, so the hero can compress in the same native animation. Android
    // only provides reliable final-frame events; its resized window then drives the same responsive layout.
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (event) =>
      transition(event, true),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', (event) =>
      transition(event, false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return layout;
}

/** Android hide coordinates can retain the navigation-bar inset in keyboard avoidance. */
export function useKeyboardVisible() {
  return useKeyboardLayout().visible;
}
