import type { ReactNode } from 'react';
import { useTheme } from 'tamagui';

/** A decorative rotating halo; the caller labels the current workflow step. */
export function ActivityIndicator({
  children,
  label,
  size = 36,
  inverse = false,
}: {
  children?: ReactNode;
  label?: string;
  size?: number;
  inverse?: boolean;
}) {
  const theme = useTheme();
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      style={{
        display: 'inline-grid',
        width: size,
        height: size,
        flexShrink: 0,
        placeItems: 'center',
        color: inverse ? theme.primaryForeground.get() : theme.actionTextThemed.get(),
      }}
    >
      <style>{`@keyframes di-activity-orbit{to{transform:rotate(360deg)}}.di-activity-orbit{animation:di-activity-orbit 3s linear infinite;transform-origin:center}@media(prefers-reduced-motion:reduce){.di-activity-orbit{animation:none}}`}</style>
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 36 36" style={{ gridArea: '1 / 1' }}>
        <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.15" />
        <circle
          className="di-activity-orbit"
          cx="18"
          cy="18"
          r="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="28 73"
          opacity="0.5"
        />
      </svg>
      <span
        aria-hidden={label ? true : undefined}
        style={{ gridArea: '1 / 1', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
      >
        {children}
      </span>
    </span>
  );
}
