import { LinkButton } from '@di/ui/marketing.web';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './audience.module.css';
import type { ReactNode } from 'react';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/**
 * Store badge + logo hang cho trang tai ung dung.
 *
 * Logo duoc dung bang inline SVG thay vi tai anh badge chinh chu: trang chay
 * offline-first (PWA) nen tranh them asset nhi phan, va inline SVG doi mau /
 * scale theo theme ma khong vo net.
 *
 * Logo giu nguyen hinh dang/mau nhan dien, con vo badge bam theme de khong tao
 * cac khoi den qua nang tren giao dien sang. Chrome Web Store dung cung he nen
 * theme vi Google khong quy dinh chat cho badge nay.
 */

export function AppleMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={marketingClasses(className)} fill="currentColor" aria-hidden="true">
      <path d="M16.9 12.7c-.03-2.72 2.22-4.03 2.32-4.09-1.26-1.85-3.23-2.1-3.93-2.13-1.67-.17-3.26.98-4.11.98-.85 0-2.15-.96-3.54-.93-1.82.03-3.5 1.06-4.44 2.68-1.89 3.29-.48 8.15 1.36 10.82.9 1.3 1.98 2.77 3.39 2.72 1.36-.06 1.88-.88 3.52-.88 1.64 0 2.1.88 3.54.85 1.46-.02 2.39-1.33 3.28-2.64 1.03-1.51 1.46-2.98 1.48-3.05-.03-.01-2.84-1.09-2.87-4.33Z" />
      <path d="M14.34 4.85c.75-.91 1.25-2.17 1.11-3.42-1.07.04-2.37.71-3.14 1.62-.69.8-1.3 2.09-1.14 3.32 1.2.09 2.42-.61 3.17-1.52Z" />
    </svg>
  );
}

export function GooglePlayMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={marketingClasses(className)} aria-hidden="true">
      <defs>
        <linearGradient id="gp-blue" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#00A0FF" />
          <stop offset="100%" stopColor="#00E3FF" />
        </linearGradient>
        <linearGradient id="gp-green" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#00C853" />
          <stop offset="100%" stopColor="#00F076" />
        </linearGradient>
        <linearGradient id="gp-yellow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE000" />
          <stop offset="100%" stopColor="#FFBD00" />
        </linearGradient>
        <linearGradient id="gp-red" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FF3A44" />
          <stop offset="100%" stopColor="#C31162" />
        </linearGradient>
      </defs>
      {/* Canh trai: tam giac xanh, xoay quanh truc doc x=3.6 */}
      <path d="M3.6 2.2 13.5 12 3.6 21.8a1.1 1.1 0 0 1-.6-1V3.2c0-.44.23-.83.6-1Z" fill="url(#gp-blue)" />
      {/* Canh tren: xanh la */}
      <path d="M3.6 2.2a1.1 1.1 0 0 1 1.1.05L17 8.55 13.5 12 3.6 2.2Z" fill="url(#gp-green)" />
      {/* Canh duoi: do */}
      <path d="M3.6 21.8 13.5 12l3.5 3.45-12.3 6.3a1.1 1.1 0 0 1-1.1.05Z" fill="url(#gp-red)" />
      {/* Dau phat: vang */}
      <path d="M17 8.55 20.6 10.4c1 .52 1 1.68 0 2.2L17 15.45 13.5 12 17 8.55Z" fill="url(#gp-yellow)" />
    </svg>
  );
}

export function ChromeMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={marketingClasses(className)} aria-hidden="true">
      <path d="M14.82 18.7 4.95 13a22 22 0 0 1 38.1 0l-9.87 5.7a10.6 10.6 0 0 0-18.36 0Z" fill="#EA4335" />
      <path d="M33.18 18.7 43.05 13A22 22 0 0 1 24 46V34.6a10.6 10.6 0 0 0 9.18-15.9Z" fill="#34A853" />
      <path d="M24 34.6V46A22 22 0 0 1 4.95 13l9.87 5.7A10.6 10.6 0 0 0 24 34.6Z" fill="#FBBC05" />
      <circle cx="24" cy="24" r="10.6" fill="#fff" />
      <circle cx="24" cy="24" r="8.8" fill="#4285F4" />
    </svg>
  );
}

export type StoreKind = 'appStore' | 'playStore' | 'chrome';

const MARKS: Record<StoreKind, (p: { className?: string }) => ReactNode> = {
  appStore: AppleMark,
  playStore: GooglePlayMark,
  chrome: ChromeMark,
};

export function StoreBadge({
  kind,
  caption,
  name,
  href,
}: {
  kind: StoreKind;
  /** Dong nho phia tren, vd "Tai ve tren" */
  caption: string;
  /** Ten kho tai — la ten thuong hieu nen khong dich */
  name: string;
  /** Link chinh thuc cua kho tai; khong co thi badge o trang thai chua co link. */
  href?: string;
}) {
  const Mark = MARKS[kind];
  const onDark = kind !== 'chrome';

  return (
    <LinkButton
      noTextWrap
      href={href}
      target="_blank"
      rel="noopener"
      disabled={!href}
      aria-label={`${caption} ${name}`}
      className={marketingClasses(`store-badge ${onDark ? 'store-badge-dark' : 'store-badge-light'}`)}
    >
      <Mark className={marketingClasses('h-7 w-7 shrink-0')} />
      <span className={marketingClasses('min-w-0 text-left')}>
        <span
          className={marketingClasses(
            'block text-[9.5px] font-semibold uppercase leading-none tracking-[0.06em] opacity-70',
          )}
        >
          {caption}
        </span>
        <span className={marketingClasses('mt-1 block truncate text-[15px] font-semibold leading-tight')}>{name}</span>
      </span>
    </LinkButton>
  );
}
