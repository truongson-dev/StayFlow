import { LoadFailedState, ToastNotice } from '@di/ui';
import { requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';

export function AuditLoadError({ error, label, onRetry }: { error: unknown; label: string; onRetry: () => void }) {
  const { t, message } = useConsoleText();
  return (
    <>
      <ToastNotice eventKey={error} action={{ label: t('Thử lại'), onPress: onRetry }}>
        {message(requestError(error))}
      </ToastNotice>
      <LoadFailedState message={t(label)} onRetry={onRetry} />
    </>
  );
}
