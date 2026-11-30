import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { Button, Plus, RefreshCw, XStack } from '@di/ui';
import { useMobileText } from '../../../shared/lib';
type PrimaryAction = { label: string; onPress: () => void };
type RefreshAction = {
  owner: symbol;
  visible: boolean;
  disabled: boolean;
  onPress: () => void;
  primaryAction?: PrimaryAction;
};
const ActionContext = createContext<RefreshAction | null>(null);
const RegisterContext = createContext<Dispatch<SetStateAction<RefreshAction | null>> | null>(null);
/** Screen-owned refresh behavior, presented in the shell's shared back/title row. */
export function MobileHeaderActionsProvider({ children }: { children: ReactNode }) {
  const [action, setAction] = useState<RefreshAction | null>(null);
  return (
    <RegisterContext.Provider value={setAction}>
      <ActionContext.Provider value={action}>{children}</ActionContext.Provider>
    </RegisterContext.Provider>
  );
}
export function useMobileHeaderRefresh({
  visible = true,
  disabled,
  onPress,
  primaryAction,
}: {
  visible?: boolean;
  disabled: boolean;
  onPress: () => void;
  primaryAction?: PrimaryAction;
}) {
  const register = useContext(RegisterContext);
  const callback = useRef(onPress);
  const primaryCallback = useRef(primaryAction?.onPress);
  useLayoutEffect(() => {
    callback.current = onPress;
    primaryCallback.current = primaryAction?.onPress;
  });
  const invoke = useCallback(() => callback.current(), []);
  const invokePrimary = useCallback(() => primaryCallback.current?.(), []);
  const primaryLabel = primaryAction?.label;
  useLayoutEffect(() => {
    if (!register || (!visible && !primaryLabel)) return;
    const owner = Symbol('screen-refresh');
    register({
      owner,
      visible,
      disabled,
      onPress: invoke,
      primaryAction: primaryLabel ? { label: primaryLabel, onPress: invokePrimary } : undefined,
    });
    return () => register((current) => (current?.owner === owner ? null : current));
  }, [register, visible, disabled, invoke, primaryLabel, invokePrimary]);
}
export function MobileHeaderRefresh({ busy }: { busy: boolean }) {
  const action = useContext(ActionContext);
  const { t } = useMobileText();
  if (!action) return null;
  return (
    <XStack gap={8} alignItems="center">
      {action.visible && (
        <Button
          intent="ghost"
          iconOnly={Boolean(action.primaryAction)}
          flexShrink={0}
          height={36}
          minHeight={36}
          gap={6}
          fontSize={14}
          hitSlop={4}
          disabled={busy || action.disabled}
          accessibilityLabel={t('Làm mới')}
          onPress={action.onPress}
        >
          <RefreshCw size={16} color="$actionTextThemed" />
          {!action.primaryAction && t('Làm mới')}
        </Button>
      )}
      {action.primaryAction && (
        <Button
          intent="ghost"
          paddingHorizontal={8}
          gap={4}
          fontSize={13}
          height={36}
          minHeight={36}
          hitSlop={4}
          accessibilityLabel={action.primaryAction.label}
          disabled={busy}
          onPress={action.primaryAction.onPress}
        >
          <Plus size={16} color="$actionTextThemed" />
          {t('Thêm')}
        </Button>
      )}
    </XStack>
  );
}
