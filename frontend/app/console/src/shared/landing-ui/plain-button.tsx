import type { ComponentPropsWithRef } from 'react';
import styles from './plain-button.module.css';

type PlainButtonProps = ComponentPropsWithRef<'button'> & {
  /** `primary` is the full-width brand submit action; omit it when the caller's own CSS draws the control. */
  tone?: 'primary';
};

/** Native `<button type="button">` for controls whose look comes from CSS, never from a hover layer of its own. */
export function PlainButton({ className, tone, type = 'button', ...props }: PlainButtonProps) {
  const classes = [styles['plain-button'], tone && styles[tone], className].filter(Boolean).join(' ');
  return <button type={type} className={classes} {...props} />;
}
