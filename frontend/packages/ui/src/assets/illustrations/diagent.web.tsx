import { applicationColorCss as color } from '../../application-colors';

const frame = (width: number, height: number, maxWidth = width) => ({
  display: 'block',
  width: '100%',
  maxWidth,
  height: 'auto',
  aspectRatio: `${width} / ${height}`,
  flexShrink: 0,
});

/** The mark's two capsules in a 48-unit square, for a caller that draws them inside its own SVG. */
export function DiAgentMarkShapes() {
  return (
    <>
      <rect
        x="4"
        y="19"
        width="28"
        height="13"
        rx="6.5"
        transform="rotate(-42 18 25.5)"
        fill={color('operationsAccentThemed')}
      />
      <rect
        x="27"
        y="20"
        width="16"
        height="11"
        rx="5.5"
        transform="rotate(-42 35 25.5)"
        fill={color('desktopChartSurface')}
      />
    </>
  );
}

/**
 * DiAgent's mark: two rounded capsules on a diagonal, the deep one carrying the light one. Decorative; the caller
 * names DiAgent in text.
 */
export function DiAgentMark({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
      <DiAgentMarkShapes />
    </svg>
  );
}

/**
 * A PMS window DiAgent is reading: the list on screen is outlined and a reading line sweeps down it, looping slowly.
 * Reduced motion leaves the line still. The run's copy and actions belong to the caller.
 */
export function DiAgentReadingIllustration() {
  const ink = color('operationsAccentThemed');
  const tint = color('operationsInfoSurfaceThemed');
  const soft = color('desktopChartSurface');
  const paper = color('surfaceWhiteThemed');
  const line = color('operationsCardBorderThemed');
  return (
    <svg viewBox="0 0 280 180" aria-hidden="true" focusable="false" style={frame(280, 180, 360)}>
      <style>{`
        @keyframes di-agent-sweep { 0% { transform: translateY(0); opacity: .9; } 85% { opacity: .9; } 100% { transform: translateY(88px); opacity: 0; } }
        @keyframes di-agent-glow { 0%,100% { opacity: .35; } 50% { opacity: .8; } }
        .di-agent-sweep { animation: di-agent-sweep 2.8s ease-in-out infinite; }
        .di-agent-glow { animation: di-agent-glow 2.8s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .di-agent-sweep, .di-agent-glow { animation: none; } }
      `}</style>
      <ellipse cx="140" cy="168" rx="120" ry="6" fill={ink} opacity=".08" />
      {/* Browser window with tabs and a toolbar. */}
      <rect x="20" y="10" width="240" height="150" rx="10" fill={paper} stroke={line} strokeWidth="2" />
      <path d="M20 34h240" stroke={line} strokeWidth="2" />
      <circle cx="34" cy="22" r="3.5" fill={soft} />
      <circle cx="46" cy="22" r="3.5" fill={soft} />
      <circle cx="58" cy="22" r="3.5" fill={soft} />
      <rect x="72" y="16" width="64" height="12" rx="4" fill={tint} />
      <rect x="20" y="34" width="240" height="20" fill={ink} />
      <rect x="32" y="41" width="56" height="6" rx="3" fill={paper} opacity=".85" />
      {/* The list DiAgent reads, outlined. */}
      <rect
        className="di-agent-glow"
        x="30"
        y="62"
        width="220"
        height="90"
        rx="8"
        fill="none"
        stroke={ink}
        strokeWidth="3"
      />
      {[70, 92, 114, 136].map((y) => (
        <g key={y}>
          <rect x="40" y={y} width="44" height="12" rx="4" fill={tint} />
          <rect x="94" y={y} width="64" height="12" rx="4" fill={soft} opacity=".7" />
          <rect x="168" y={y} width="72" height="12" rx="4" fill={tint} />
        </g>
      ))}
      <rect className="di-agent-sweep" x="34" y="64" width="212" height="3" rx="1.5" fill={ink} opacity=".9" />
    </svg>
  );
}

/**
 * A door left ajar with light behind it: the PMS asks to be signed in to again. The door eases a little open and
 * back, looping slowly; reduced motion leaves it still. Copy and actions belong to the caller.
 */
export function DiAgentSignInIllustration() {
  const ink = color('operationsAccentThemed');
  const tint = color('operationsInfoSurfaceThemed');
  const paper = color('surfaceWhiteThemed');
  const warm = color('desktopWarningIconSurface');
  const amber = color('operationsWarningTextThemed');
  return (
    <svg viewBox="0 0 200 150" aria-hidden="true" focusable="false" style={frame(200, 150, 220)}>
      <style>{`
        @keyframes di-agent-door { 0%,100% { transform: skewY(0deg) scaleX(1); } 50% { transform: skewY(-3deg) scaleX(.9); } }
        .di-agent-door { animation: di-agent-door 3.6s ease-in-out infinite; transform-box: fill-box; transform-origin: right center; }
        @media (prefers-reduced-motion: reduce) { .di-agent-door { animation: none; } }
      `}</style>
      <path d="M30 136h150l-22-12H52Z" fill={tint} />
      <rect x="40" y="44" width="34" height="80" rx="4" fill={tint} />
      <rect x="140" y="38" width="30" height="86" rx="4" fill={tint} />
      {/* Door frame and the warm light of the open doorway. */}
      <rect x="66" y="26" width="72" height="100" rx="4" fill={warm} stroke={ink} strokeWidth="3" />
      <g className="di-agent-door">
        <path d="M104 22l34 6v98l-34 6Z" fill={ink} />
        <circle cx="114" cy="80" r="4" fill={paper} />
      </g>
      <circle cx="58" cy="30" r="9" fill={warm} stroke={amber} strokeWidth="2.5" />
      <path d="M58 25v6m0 3v1" stroke={amber} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * A PMS screen whose layout changed, being learned again: its panels fill in one after another, looping slowly.
 * Reduced motion leaves them filled. Copy, progress and actions belong to the caller.
 */
export function DiAgentRelearnIllustration() {
  const ink = color('operationsAccentThemed');
  const tint = color('operationsInfoSurfaceThemed');
  const soft = color('desktopChartSurface');
  const paper = color('surfaceWhiteThemed');
  return (
    <svg viewBox="0 0 220 150" aria-hidden="true" focusable="false" style={frame(220, 150, 240)}>
      <style>{`
        @keyframes di-agent-fill { 0%,20% { opacity: .25; } 45%,100% { opacity: 1; } }
        .di-agent-fill { animation: di-agent-fill 3.2s ease-in-out infinite alternate; }
        @media (prefers-reduced-motion: reduce) { .di-agent-fill { animation: none; } }
      `}</style>
      <rect x="150" y="10" width="56" height="112" rx="8" fill={tint} />
      <rect x="10" y="40" width="40" height="96" rx="8" fill={tint} />
      <rect x="24" y="22" width="172" height="112" rx="8" fill={paper} stroke={ink} strokeWidth="3" />
      <path d="M24 40h172M70 40v94" stroke={ink} strokeWidth="2.5" />
      <circle cx="36" cy="31" r="2.5" fill={ink} />
      <circle cx="45" cy="31" r="2.5" fill={ink} />
      <circle cx="54" cy="31" r="2.5" fill={ink} />
      {[52, 66, 80].map((y) => (
        <rect key={y} x="32" y={y} width="30" height="8" rx="4" fill={soft} />
      ))}
      {[
        [80, 52],
        [118, 52],
        [156, 52],
        [80, 88],
        [118, 88],
        [156, 88],
      ].map(([x, y], index) => (
        <rect
          key={`${x}-${y}`}
          className="di-agent-fill"
          style={{ animationDelay: `${index * 0.25}s` }}
          x={x}
          y={y}
          width="32"
          height="26"
          rx="4"
          fill={soft}
        />
      ))}
    </svg>
  );
}
