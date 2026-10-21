import { applicationColorCss as color } from '../../application-colors';

/**
 * Decorative scene for the cash shift prompts: an open cash drawer holding notes and coins (`open`, the sparks above it
 * pulse), or a drawer beside a clock whose hand sweeps slowly (`closing`). Reduced motion leaves both scenes still.
 * Copy and actions belong to the caller.
 */
export function CashShiftIllustration({ kind }: { kind: 'open' | 'closing' }) {
  const ink = color('operationsAccentThemed');
  const tint = color('operationsInfoSurfaceThemed');
  const paper = color('surfaceWhite');
  const gold = color('operationsWarningTextThemed');
  const goldSoft = color('desktopWarningIconSurface');
  return (
    <svg
      viewBox="0 0 200 120"
      aria-hidden="true"
      focusable="false"
      style={{
        display: 'block',
        width: '100%',
        maxWidth: 190,
        height: 'auto',
        aspectRatio: '200 / 120',
        flexShrink: 0,
      }}
    >
      <style>{`
        @keyframes di-cash-spark { 0%,100% { opacity: .35; } 50% { opacity: 1; } }
        @keyframes di-cash-hand { to { transform: rotate(360deg); } }
        @keyframes di-cash-coin { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
        .di-cash-spark { animation: di-cash-spark 2.4s ease-in-out infinite; }
        .di-cash-spark-2 { animation-delay: .5s; }
        .di-cash-spark-3 { animation-delay: 1s; }
        .di-cash-hand { animation: di-cash-hand 12s linear infinite; transform-box: view-box; transform-origin: 156px 38px; }
        .di-cash-coin { animation: di-cash-coin 3.2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .di-cash-spark, .di-cash-hand, .di-cash-coin { animation: none; }
        }
      `}</style>
      {kind === 'closing' && <ellipse cx="100" cy="62" rx="88" ry="52" fill={tint} />}
      <ellipse cx="100" cy="110" rx="70" ry="4" fill={ink} opacity=".1" />
      <g stroke={ink} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        {kind === 'open' ? (
          <>
            <path className="di-cash-spark" d="M100 14v10" />
            <path className="di-cash-spark di-cash-spark-2" d="M78 20l5 8" />
            <path className="di-cash-spark di-cash-spark-3" d="M122 20l-5 8" />
            {/* Notes lying in the tray. */}
            <path d="M58 62l30-8 24 6-30 10z" fill={paper} />
            <path d="M58 62l24 6 30-6" opacity=".35" />
            <circle className="di-cash-coin" cx="128" cy="66" r="7" fill={goldSoft} stroke={gold} />
            <circle className="di-cash-coin" cx="136" cy="76" r="7" fill={goldSoft} stroke={gold} />
            {/* Drawer. */}
            <path d="M46 78l12-22h84l12 22z" fill={tint} />
            <rect x="46" y="78" width="108" height="26" rx="4" fill={ink} />
            <circle cx="100" cy="92" r="3.5" fill={paper} stroke="none" />
          </>
        ) : (
          <>
            <circle cx="156" cy="38" r="24" fill={paper} />
            <path d="M156 20v4m0 28v4m-18-18h4m28 0h4" opacity=".4" />
            <path d="M156 38l9 6" strokeWidth="3" />
            <g className="di-cash-hand">
              <path d="M156 38V25" strokeWidth="3" />
            </g>
            <circle cx="156" cy="38" r="2.5" fill={ink} stroke="none" />
            <path d="M50 70l10-18h70l10 18z" fill={paper} />
            <path d="M60 52v-4m70 4v-4" opacity=".4" />
            <rect x="44" y="70" width="112" height="34" rx="5" fill={ink} />
            <rect x="56" y="78" width="88" height="8" rx="3" fill={tint} stroke="none" opacity=".35" />
            <circle cx="100" cy="94" r="3.5" fill={paper} stroke="none" />
            <path className="di-cash-spark" d="M36 44l7 5m-7-17l8 3" opacity=".6" />
          </>
        )}
      </g>
    </svg>
  );
}
