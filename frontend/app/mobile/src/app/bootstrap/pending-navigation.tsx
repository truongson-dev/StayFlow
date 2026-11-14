import { useEffect, useRef, useState } from 'react';
import { ToastNotice, LoadFailedState, LoadingSkeleton, Stack } from '@di/ui';
import { useMobileText } from '../../shared/lib';

/** Mount the destination shell before resolving its session/connection prerequisites. */
export function PendingNavigation<T>({
  resolve,
  onResolved,
  variant,
}: {
  resolve: (signal: AbortSignal) => Promise<T>;
  onResolved: (destination: T) => void;
  variant: 'detail' | 'chat';
}) {
  const { t, errorText } = useMobileText();
  const callback = useRef(onResolved);
  callback.current = onResolved;
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setError(null);
    void resolve(controller.signal)
      .then((destination) => {
        if (active) callback.current(destination);
      })
      .catch((reason) => {
        if (active) setError(reason);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [resolve, attempt]);
  const retry = () => setAttempt((value) => value + 1);
  return (
    <Stack flex={1} padding={14} paddingHorizontal="$lg">
      {error ? (
        <>
          <ToastNotice tone="error" action={{ label: t('Thử lại'), onPress: retry }} eventKey={error}>
            {errorText(error)}
          </ToastNotice>
          {/* The failed load stays explained after the toast is dismissed (R7-console-02). */}
          <LoadFailedState
            message={variant === 'chat' ? t('Chưa tải được cuộc trò chuyện.') : t('Chưa tải được nội dung.')}
            onRetry={retry}
          />
        </>
      ) : (
        <LoadingSkeleton variant={variant} />
      )}
    </Stack>
  );
}
