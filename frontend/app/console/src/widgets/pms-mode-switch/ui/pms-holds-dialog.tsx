import { useEffect, useId, useRef, type ComponentType } from 'react';
import { Bed, Briefcase, Button, Calendar, Clipboard, Clock, Wallet, type IconProps } from '@di/ui';
import { restoreFocus } from '@di/ui/desktop.web';
import { PmsHoldsIllustration } from '@di/ui/pms-holds.web';
import type { PmsHolds, PmsHoldTarget } from '@repo/entities/pms';
import { useConsoleText } from '@/shared/i18n';
import { pmsHoldGroups, type PmsHoldGroup } from '../model/pms-hold-groups';
import styles from './pms-holds-dialog.module.css';

const groupIcons: Record<PmsHoldGroup['key'], ComponentType<IconProps>> = {
  'in-house': Bed,
  awaiting: Calendar,
  deposit: Wallet,
  balance: Clipboard,
  debt: Briefcase,
  'cash-shift': Clock,
};

/**
 * Tells the Owner what StayFlow still holds, so the hotel cannot leave native mode yet. Every item has its own row
 * and an "Open" that only navigates to it; nothing is cancelled, refunded or changed from here. It is a blocking
 * notice: Escape and the one action both call `onDismiss`.
 */
export function PmsHoldsDialog({
  holds,
  canOpen,
  onOpen,
  onDismiss,
}: {
  holds: PmsHolds;
  /** Whether the Owner may read the record: a row they cannot open keeps its text and offers no "Mở". */
  canOpen: (target: PmsHoldTarget) => boolean;
  onOpen: (target: PmsHoldTarget) => void;
  onDismiss: () => void;
}) {
  const { t, intl } = useConsoleText();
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
  const groups = pmsHoldGroups(holds, { t, intl });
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
      <div className={styles.header}>
        <PmsHoldsIllustration />
        <h2 id={titleId} className={styles.title}>
          {t('Chưa thể chuyển sang PMS ngoài')}
        </h2>
        <p id={bodyId} className={styles.body}>
          {t('PMS ngoài không giữ tiền trong StayFlow. Xử lý xong các việc dưới đây rồi quay lại đổi.')}
        </p>
      </div>
      <div className={styles.list}>
        {groups.map((group) => {
          const Icon = groupIcons[group.key];
          return (
            <section key={group.key} className={styles.group} aria-label={group.title}>
              <span className={styles.icon} aria-hidden="true">
                <Icon size={24} color="$actionTextThemed" />
              </span>
              <h3 className={styles.groupTitle}>{t('{0} · {1}', group.title, group.rows.length)}</h3>
              <ul className={styles.rows}>
                {group.rows.map((row) => (
                  <li key={row.key} className={styles.row}>
                    <span className={styles.text}>{row.text}</span>
                    {row.target && canOpen(row.target) && (
                      <Button
                        intent="outline"
                        compactAction
                        aria-label={t('Mở {0}', row.text)}
                        onPress={() => onOpen(row.target!)}
                      >
                        {t('Mở')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <div className={styles.footer}>
        <Button onPress={onDismiss}>{t('Đã hiểu')}</Button>
      </div>
    </dialog>
  );
}
