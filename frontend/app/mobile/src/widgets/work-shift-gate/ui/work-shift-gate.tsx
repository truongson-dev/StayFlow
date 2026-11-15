import type { ReactNode } from 'react';
import { Info, LoadFailedState, Spinner, Stack, Text, XStack, useApplicationColor } from '../../../shared/mobile-ui';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';

export type WorkShiftGateProps = {
  state: 'checking' | 'error' | 'off-duty';
  /** Shown above the shift panel while off duty, so the screen still greets the person by role. */
  greeting?: ReactNode;
  workShiftPanel: ReactNode;
  onRetry: () => void;
};

/** App owns duty eligibility and mounts operational screens only after this gate opens. */
export function WorkShiftGate({ state, greeting, workShiftPanel, onRetry }: WorkShiftGateProps) {
  const { t } = useMobileText();
  const headerStart = useApplicationColor('operationsActionPressed');
  const headerAccent = useApplicationColor('mobileActionLink');
  const pageBackground = useApplicationColor('operationsSurfaceSubtleThemed');
  return (
    <Stack
      flexGrow={state === 'off-duty' ? 1 : undefined}
      padding={14}
      paddingHorizontal="$lg"
      gap={12}
      style={
        state === 'off-duty'
          ? {
              experimental_backgroundImage: `linear-gradient(180deg, ${headerStart} 0px, ${headerAccent} 120px, ${pageBackground} 340px)`,
            }
          : undefined
      }
    >
      {state === 'checking' ? (
        <Stack role="status" alignItems="center" paddingVertical={32} gap={10}>
          <Spinner accessibilityLabel={t('Đang kiểm tra ca làm việc…')} />
          <Text color="$mobileTextSecondary" textAlign="center">
            {t('Đang kiểm tra ca làm việc…')}
          </Text>
        </Stack>
      ) : state === 'error' ? (
        <LoadFailedState message={t('Chưa kiểm tra được ca làm việc.')} onRetry={onRetry} />
      ) : (
        <>
          {greeting}
          {workShiftPanel}
          <XStack
            padding={12}
            gap={8}
            alignItems="flex-start"
            borderRadius={16}
            borderWidth={1}
            borderColor="$operationsBorderThemed"
            backgroundColor="$surfaceWhiteThemed"
            $theme-dark={mobileDarkCardFrame}
          >
            <Stack width={16} height={20} alignItems="center" justifyContent="center" flexShrink={0} aria-hidden>
              <Info size={14} color="$mobileTextSecondary" />
            </Stack>
            <Text flex={1} minWidth={0} color="$mobileTextSecondary" fontSize={14} lineHeight={20}>
              {t('Bạn vẫn có thể xem hồ sơ, đổi ngôn ngữ, mở cài đặt hoặc đăng xuất.')}
            </Text>
          </XStack>
        </>
      )}
    </Stack>
  );
}
