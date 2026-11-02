import { useEffect, useId, useRef } from 'react';
import type { DocImage } from '@/shared/landing-content';
import { websitePath } from '@/shared/landing-platform';
import { PlainButton } from './plain-button';
import styles from './image-lightbox.module.css';

/** Native modal with viewport fitting, scroll lock and focus returned to its opener. */
export function ImageLightbox({
  image,
  title,
  closeLabel,
  onClose,
}: {
  image: DocImage | null;
  title: string;
  closeLabel: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isOpen = Boolean(image);
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    const element = dialog.current;
    document.body.style.overflow = 'hidden';
    element?.showModal();
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, [isOpen]);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-wide={image?.frame === 'screen'}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      <div className={styles.dialogContent}>
        <div className={styles.dialogHeader}>
          <h3 id={titleId} className={styles.dialogTitle}>
            {title}
          </h3>
          <PlainButton
            className={styles.close}
            aria-label={closeLabel}
            title={closeLabel}
            onClick={() => dialog.current?.close()}
          >
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
            </svg>
          </PlainButton>
        </div>
        <div className={styles.imageCanvas}>
          {image && <img src={websitePath(image.src)} alt={image.alt} className={styles.enlarged} />}
        </div>
      </div>
    </dialog>
  );
}
