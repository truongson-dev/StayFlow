import { applicationColorCss as color } from '../../application-colors';

/**
 * Decorative scene for the list of what StayFlow still holds before a hotel can leave native mode: the hotel building
 * beside a checklist whose boxes tick one after another. The ticks and the lit windows loop slowly; reduced motion
 * leaves the scene still. Copy and actions belong to the caller.
 */
export function PmsHoldsIllustration() {
  const ink = color('operationsAccentThemed');
  const tint = color('operationsInfoSurfaceThemed');
  const soft = color('desktopChartSurface');
  const paper = color('surfaceWhite');
  const amber = color('operationsWarningTextThemed');
  const amberSoft = color('desktopWarningIconSurface');
  return (
    <svg
      viewBox="0 0 200 120"
      aria-hidden="true"
      focusable="false"
      style={{
        display: 'block',
        width: '100%',
        maxWidth: 160,
        height: 'auto',
        aspectRatio: '200 / 120',
        flexShrink: 0,
      }}
    >
      <style>{`
        @keyframes di-holds-tick { 0%,20% { opacity: 0; } 35%,85% { opacity: 1; } 100% { opacity: 0; } }
        @keyframes di-holds-window { 0%,100% { opacity: .45; } 50% { opacity: 1; } }
        .di-holds-tick { animation: di-holds-tick 4.8s ease-in-out infinite; }
        .di-holds-tick-2 { animation-delay: 1s; }
        .di-holds-tick-3 { animation-delay: 2s; }
        .di-holds-window { animation: di-holds-window 3.6s ease-in-out infinite; }
        .di-holds-window-2 { animation-delay: 1.2s; }
        @media (prefers-reduced-motion: reduce) {
          .di-holds-tick, .di-holds-window { animation: none; }
        }
      `}</style>
      <ellipse cx="96" cy="64" rx="88" ry="52" fill={tint} />
      <ellipse cx="100" cy="112" rx="86" ry="4" fill={ink} opacity=".1" />
      <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {/* Hotel. */}
        <rect x="26" y="40" width="64" height="70" rx="4" fill={paper} />
        <rect x="20" y="30" width="76" height="14" rx="3" fill={ink} />
        <path d="M56 30v-8m-6 0h12" />
        <path d="M44 110V92a8 8 0 0 1 16 0v18" fill={soft} />
        <path d="M38 56h8m8 0h8m8 0h8M38 70h8m8 0h8m8 0h8" opacity=".55" />
        <rect className="di-holds-window" x="38" y="54" width="8" height="5" rx="1" fill={amber} stroke="none" />
        <rect
          className="di-holds-window di-holds-window-2"
          x="70"
          y="68"
          width="8"
          height="5"
          rx="1"
          fill={amber}
          stroke="none"
        />
        {/* Checklist. */}
        <rect x="108" y="24" width="72" height="88" rx="6" fill={paper} />
        <rect x="128" y="18" width="32" height="12" rx="4" fill={soft} />
        <rect x="118" y="42" width="11" height="11" rx="3" fill={amberSoft} />
        <rect x="118" y="64" width="11" height="11" rx="3" fill={amberSoft} />
        <rect x="118" y="86" width="11" height="11" rx="3" fill={amberSoft} />
        <path d="M137 47h30M137 69h24M137 91h28" opacity=".45" />
        <path className="di-holds-tick" d="m120 47.5 2.6 2.6 4.4-5" fill="none" stroke={amber} strokeWidth="2.4" />
        <path
          className="di-holds-tick di-holds-tick-2"
          d="m120 69.5 2.6 2.6 4.4-5"
          fill="none"
          stroke={amber}
          strokeWidth="2.4"
        />
        <path
          className="di-holds-tick di-holds-tick-3"
          d="m120 91.5 2.6 2.6 4.4-5"
          fill="none"
          stroke={amber}
          strokeWidth="2.4"
        />
      </g>
    </svg>
  );
}
