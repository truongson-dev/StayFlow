import { applicationColorCss as color } from '../../application-colors';

/**
 * Decorative scene for erasing a guest's personal data: an identity card with a photo, a shield of protection, and an
 * eraser that passes over the card's lines and rubs them out, then lets them come back. The loop is slow and gentle;
 * reduced motion leaves the card still with its lines in place. Copy and actions belong to the caller.
 */
export function EraseGuestIllustration() {
  const ink = color('operationsAccentThemed');
  const tint = color('operationsInfoSurfaceThemed');
  const soft = color('desktopChartSurface');
  const paper = color('surfaceWhite');
  const danger = color('actionDanger');
  return (
    <svg
      viewBox="0 0 240 140"
      aria-hidden="true"
      focusable="false"
      style={{
        display: 'block',
        width: '100%',
        maxWidth: 200,
        height: 'auto',
        aspectRatio: '240 / 140',
        flexShrink: 0,
      }}
    >
      <style>{`
        @keyframes di-erase-sweep {
          0%, 18% { transform: translate(0px, 0px); }
          58% { transform: translate(-74px, 8px); }
          74% { transform: translate(-74px, 8px); }
          100% { transform: translate(0px, 0px); }
        }
        @keyframes di-erase-line {
          0%, 22% { opacity: 1; }
          30%, 78% { opacity: 0; }
          90%, 100% { opacity: 1; }
        }
        .di-erase-eraser { animation: di-erase-sweep 5.2s ease-in-out infinite; }
        .di-erase-line { animation: di-erase-line 5.2s ease-in-out infinite; }
        .di-erase-line-mid { animation-delay: .56s; }
        .di-erase-line-left { animation-delay: 1.13s; }
        @media (prefers-reduced-motion: reduce) {
          .di-erase-eraser, .di-erase-line { animation: none; }
        }
      `}</style>
      <ellipse cx="116" cy="72" rx="100" ry="58" fill={tint} />
      <ellipse cx="120" cy="128" rx="92" ry="4" fill={ink} opacity=".1" />
      <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {/* Identity card. */}
        <rect x="48" y="32" width="124" height="82" rx="6" fill={paper} />
        <circle cx="76" cy="62" r="11" fill={soft} />
        <path d="M58 98c2-12 10-18 18-18s16 6 18 18z" fill={soft} />
        {/* Lines of data in three columns; the eraser passes the rightmost one first and rubs each out as it goes. */}
        <g strokeWidth="4" opacity=".55">
          <g className="di-erase-line">
            <path d="M144 52h16M144 66h16M144 80h16" />
          </g>
          <g className="di-erase-line di-erase-line-mid">
            <path d="M124 52h16M124 66h16M124 80h16" />
          </g>
          <g className="di-erase-line di-erase-line-left">
            <path d="M104 52h16M104 66h16M104 80h16" />
          </g>
        </g>
        <path d="M104 98h40" opacity=".3" />
        {/* Shield of protection. */}
        <path d="M54 84 70 78l16 6v12c0 10-7 17-16 21-9-4-16-11-16-21z" fill={ink} />
        <path d="m62 98 6 6 11-12" fill="none" stroke={paper} strokeWidth="3" />
        {/* Eraser. */}
        <g className="di-erase-eraser">
          <g transform="rotate(-28 190 58)">
            <rect x="170" y="46" width="42" height="24" rx="5" fill={paper} />
            <path d="M190 46h12a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5h-12z" fill={danger} />
          </g>
        </g>
      </g>
    </svg>
  );
}
