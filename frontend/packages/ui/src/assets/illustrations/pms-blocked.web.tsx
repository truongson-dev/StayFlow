import { applicationColorCss as color } from '../../application-colors';

/**
 * Decorative scene for a hotel whose PMS lives elsewhere: a receptionist at the front desk, sync arrows to the
 * external system's window and a lock on what StayFlow does not keep. The arrows drift sideways and the lock pulses
 * softly, both looping slowly; reduced motion leaves the scene still. Copy and actions belong to the caller.
 */
export function PmsBlockedIllustration() {
  const ink = color('operationsAccentThemed');
  const tint = color('operationsInfoSurfaceThemed');
  const soft = color('desktopChartSurface');
  const paper = color('surfaceWhite');
  const skin = color('desktopWarningBorder');
  const amber = color('operationsWarningTextThemed');
  const amberSoft = color('desktopWarningIconSurface');
  return (
    <svg
      viewBox="0 0 240 150"
      aria-hidden="true"
      focusable="false"
      style={{
        display: 'block',
        width: '100%',
        maxWidth: 240,
        height: 'auto',
        aspectRatio: '240 / 150',
        flexShrink: 0,
      }}
    >
      <style>{`
        @keyframes di-pms-sync-out { 0%,100% { transform: translateX(-3px); } 50% { transform: translateX(3px); } }
        @keyframes di-pms-sync-in { 0%,100% { transform: translateX(3px); } 50% { transform: translateX(-3px); } }
        @keyframes di-pms-lock-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.07); } }
        @keyframes di-pms-lock-halo { 0%,100% { opacity: .35; transform: scale(1); } 50% { opacity: .7; transform: scale(1.12); } }
        .di-pms-sync-out { animation: di-pms-sync-out 3.6s ease-in-out infinite; }
        .di-pms-sync-in { animation: di-pms-sync-in 3.6s ease-in-out infinite; }
        .di-pms-lock { animation: di-pms-lock-pulse 3.2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
        .di-pms-lock-halo { animation: di-pms-lock-halo 3.2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
        @media (prefers-reduced-motion: reduce) {
          .di-pms-sync-out, .di-pms-sync-in, .di-pms-lock, .di-pms-lock-halo { animation: none; }
        }
      `}</style>
      <ellipse cx="104" cy="82" rx="96" ry="64" fill={tint} />
      <ellipse cx="112" cy="136" rx="92" ry="5" fill={ink} opacity=".1" />
      <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {/* Back wall board behind the receptionist. */}
        <rect x="40" y="32" width="68" height="54" rx="5" fill={paper} />
        <path d="M50 44h24M50 53h18M50 62h22" opacity=".4" />
        {/* Receptionist. */}
        <path d="M70 96c0-14 8-22 20-22s20 8 20 22Z" fill={ink} />
        <path d="m84 76 6 8 6-8" fill={paper} />
        <circle cx="90" cy="62" r="11" fill={skin} />
        <path d="M79 61c0-10 6-15 12-15 7 0 11 5 11 13-4-2-9-5-12-9-2 5-7 9-11 11Z" fill={ink} />
        {/* Front desk with a bell and a laptop. */}
        <rect x="32" y="94" width="116" height="36" rx="4" fill={soft} />
        <rect x="28" y="90" width="124" height="9" rx="3" fill={ink} />
        <rect x="64" y="108" width="32" height="10" rx="3" fill={tint} opacity=".9" />
        <path d="M44 90a8 8 0 0 1 16 0Z" fill={amber} />
        <path d="M52 80v2" />
        <rect x="108" y="78" width="26" height="12" rx="2" fill={ink} />
        {/* External system window. */}
        <rect x="160" y="22" width="68" height="52" rx="6" fill={paper} />
        <path d="M160 34h68" />
        <circle cx="167" cy="28" r="1.4" fill={ink} stroke="none" />
        <circle cx="173" cy="28" r="1.4" fill={ink} stroke="none" />
        <rect x="168" y="42" width="16" height="22" rx="3" fill={soft} />
        <path d="M190 44h28M190 52h22M190 60h26" opacity=".4" />
        <path d="M194 74v8m-12 0h24" />
        {/* Sync arrows between the desk and the window. */}
        <g className="di-pms-sync-out">
          <path d="M118 44h30m-6-5 6 5-6 5" fill="none" strokeWidth="2.4" />
        </g>
        <g className="di-pms-sync-in">
          <path d="M148 58h-30m6-5-6 5 6 5" fill="none" strokeWidth="2.4" />
        </g>
      </g>
      {/* Lock badge: StayFlow keeps nothing here. */}
      <circle className="di-pms-lock-halo" cx="188" cy="108" r="24" fill={amberSoft} />
      <g className="di-pms-lock">
        <circle cx="188" cy="108" r="19" fill={amberSoft} stroke={skin} strokeWidth="2" />
        <path d="M181 105v-4a7 7 0 0 1 14 0v4" fill="none" stroke={amber} strokeWidth="3" strokeLinecap="round" />
        <rect x="177" y="104" width="22" height="16" rx="4" fill={amber} />
        <path d="M188 110v4" stroke={amberSoft} strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}
