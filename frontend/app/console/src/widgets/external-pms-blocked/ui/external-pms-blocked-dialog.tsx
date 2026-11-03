import { useEffect, useId, useRef } from 'react';
import { Button } from '@di/ui';
import { restoreFocus } from '@di/ui/desktop.web';
import { PmsBlockedIllustration } from '@di/ui/pms-blocked.web';
import { useConsoleText } from '@/shared/i18n';
import styles from './external-pms-blocked-dialog.module.css';

/**
 * Tells a hotel on an external PMS why a StayFlow-PMS-only screen is not available, in place of that screen. It is a
 * blocking notice: Escape and the single action both call `onDismiss`, the caller decides where the person goes.
 * `reason` is the translatable sentence of the blocked tab; it names no software, as StayFlow does not know which one an
 * external hotel runs.
 */
export function ExternalPmsBlockedDialog({ reason, onDismiss }: { reason: string; onDismiss: () => void }) {
  const { t } = useConsoleText();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = dialog.ownerDocument.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous?.isConnected) restoreFocus(previous);
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <div className={styles.content}>
        <PmsBlockedIllustration />
        <h2 id={titleId} className={styles.title}>
          {t('Tính năng này không dùng cho khách sạn dùng PMS ngoài')}
        </h2>
        <p id={bodyId} className={styles.body}>
          {t(reason)}
        </p>
        <div className={styles.action}>
          <Button onPress={onDismiss}>{t('Tôi hiểu rồi')}</Button>
        </div>
      </div>
    </dialog>
  );
}
