import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Alert, BackHandler, Keyboard, type ScrollView } from 'react-native';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { WorkspaceText } from './workspace-context';
import type { Screen } from './workspace-screen';

export type ScreenStack = ReturnType<typeof useScreenStack>;

/**
 * The workspace navigation stack. Leaving a task with a running upload or an unsent draft asks first; only Settings
 * opens while the workspace is not admitted.
 */
export function useScreenStack({
  runtime,
  scope,
  workspaceMountedRef,
  t,
}: {
  runtime: Pick<PlatformRuntime, 'getSessionScope'>;
  scope: string;
  workspaceMountedRef: RefObject<boolean>;
  t: WorkspaceText['t'];
}) {
  const [screens, setScreens] = useState<Screen[]>([{ name: 'home' }]);
  const screen = screens[screens.length - 1]!;
  const scroll = useRef<ScrollView>(null);
  const taskNavigation = useRef({ busy: false, dirty: false });
  const onTaskNavigationState = useCallback((state: { busy: boolean; dirty: boolean }) => {
    taskNavigation.current = state;
  }, []);
  function navigate(action: () => void) {
    if (taskNavigation.current.busy) {
      Alert.alert(
        t('Đang xử lý công việc'),
        t('Vui lòng chờ gửi ảnh hoặc hoàn thành công việc trước khi rời màn hình.'),
      );
      return;
    }
    if (taskNavigation.current.dirty) {
      Alert.alert(
        t('Rời công việc đang chỉnh sửa?'),
        t('Ghi chú và ảnh chưa gửi sẽ bị bỏ. Ảnh đã tải lên vẫn được giữ để tiếp tục.'),
        [
          { text: t('Tiếp tục chỉnh sửa'), style: 'cancel' },
          {
            text: t('Bỏ bản nháp'),
            style: 'destructive',
            onPress: () => {
              if (!taskNavigation.current.busy && runtime.getSessionScope() === scope) action();
            },
          },
        ],
      );
      return;
    }
    action();
  }
  function open(next: Screen) {
    if (next.name !== 'settings' && !workspaceMountedRef.current) return;
    navigate(() => {
      if (next.name === 'settings' || workspaceMountedRef.current) setScreens((previous) => [...previous, next]);
    });
  }
  function back() {
    navigate(() => setScreens((previous) => (previous.length > 1 ? previous.slice(0, -1) : previous)));
  }
  return { screens, screen, setScreens, scroll, taskNavigation, onTaskNavigationState, open, back };
}

/** Every new screen starts at the top with the keyboard closed. */
export function useScreenScrollReset(screen: Screen, scroll: RefObject<ScrollView | null>) {
  useEffect(() => {
    Keyboard.dismiss();
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [screen]);
}

/** Android back closes the channel picker, then pops the stack; it waits while a sign-out or shift end runs. */
export function useHardwareBack({
  signOutPending,
  settingsSignOutPending,
  endShiftPending,
  channelPickerOpen,
  closeChannelPicker,
  depth,
  back,
}: {
  signOutPending: boolean;
  settingsSignOutPending: boolean;
  endShiftPending: boolean;
  channelPickerOpen: boolean;
  closeChannelPicker: () => void;
  depth: number;
  back: () => void;
}) {
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (signOutPending || settingsSignOutPending || endShiftPending) return true;
      if (channelPickerOpen) {
        closeChannelPicker();
        return true;
      }
      if (depth <= 1) return false;
      back();
      return true;
    });
    return () => subscription.remove();
  }, [channelPickerOpen, depth, signOutPending, settingsSignOutPending, endShiftPending]);
}
