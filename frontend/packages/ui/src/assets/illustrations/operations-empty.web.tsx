import { applicationColorCss as color } from '../../application-colors';

/** Decorative operational states. Data, explanations and actions belong to the consumer. */
export function OperationsEmptyIllustration({
  kind,
  compact = false,
}: {
  kind: 'off-duty' | 'notifications' | 'rooms' | 'staff' | 'tasks' | 'search' | 'waiting' | 'desk';
  compact?: boolean;
}) {
  const ink = color('operationsAccentThemed');
  const soft = color('operationsInfoSurfaceThemed');
  const paper = 'var(--background)';
  return (
    <svg
      viewBox="0 0 280 190"
      aria-hidden="true"
      focusable="false"
      style={{ width: '100%', maxWidth: 250, height: compact ? 112 : 170, display: 'block', flexShrink: 0 }}
    >
      <style>{`
        @keyframes di-quiet-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
        .di-quiet-detail { animation: di-quiet-float 4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
        @keyframes di-inspection-orbit { to { transform: rotate(360deg); } }
        @keyframes di-inspection-breathe { 0%,100% { opacity: .55; } 50% { opacity: 1; } }
        .di-inspection-hand { animation: di-inspection-orbit 16s linear infinite; transform-box: view-box; transform-origin: 140px 94px; }
        .di-inspection-halo { animation: di-inspection-breathe 4s ease-in-out infinite; }
        @keyframes di-desk-bell { 0%,70%,100% { transform: rotate(0); } 78% { transform: rotate(-5deg); } 86% { transform: rotate(4deg); } 94% { transform: rotate(-2deg); } }
        .di-desk-bell { animation: di-desk-bell 5s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 100%; }
        @media (prefers-reduced-motion: reduce) {
          .di-quiet-detail, .di-inspection-hand, .di-inspection-halo, .di-desk-bell { animation: none; }
        }
      `}</style>
      <ellipse cx="140" cy="92" rx="103" ry="77" fill={soft} />
      <ellipse cx="140" cy="166" rx="85" ry="5" fill={ink} opacity=".08" />
      <g stroke={ink} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        {kind === 'desk' ? (
          <>
            <rect x="170" y="44" width="52" height="56" rx="4" fill={paper} />
            <path d="M196 44v56M170 72h52" opacity=".3" />
            <path
              d="M84 88c-12-5-15-19-9-31 10 5 13 17 9 31zM84 88c4-14 14-22 27-24-1 13-11 22-27 24zM84 88V66"
              fill={soft}
            />
            <rect x="75" y="88" width="18" height="14" rx="3" fill={soft} />
            <rect x="58" y="102" width="164" height="9" rx="3" fill={paper} />
            <rect x="66" y="111" width="148" height="45" rx="3" fill={paper} />
            <path d="M66 111v45M74 119v30" opacity=".35" />
            <g className="di-desk-bell">
              <path d="M110 99a20 20 0 0 1 40 0z" fill={soft} />
              <path d="M130 79v-5m-6 0h12" />
              <path d="M105 99h50" />
              <path d="M118 90a13 13 0 0 1 6-7" opacity=".5" />
            </g>
            <g className="di-quiet-detail">
              <path d="M155 76l7-6m-32-4v-8" />
            </g>
          </>
        ) : kind === 'waiting' ? (
          <>
            <circle
              className="di-inspection-halo"
              cx="140"
              cy="94"
              r="63"
              fill="none"
              strokeWidth="8"
              strokeOpacity=".12"
            />
            <circle cx="140" cy="94" r="53" fill={paper} strokeWidth="4" />
            <path d="M140 49v7m0 76v7m-45-45h7m76 0h7" opacity=".45" />
            <path d="M140 94l22 15" fill="none" strokeWidth="5" />
            <g className="di-inspection-hand">
              <path d="M140 94V64" fill="none" strokeWidth="4" />
            </g>
            <circle cx="140" cy="94" r="4" fill={ink} stroke="none" />
            <path d="m188 35 7-10m5 25 12-4m-34-21 1-12" strokeWidth="3" />
          </>
        ) : kind === 'off-duty' || kind === 'notifications' ? (
          <>
            <path d="M95 122c12-13 12-21 12-44a33 33 0 0 1 66 0c0 23 0 31 12 44z" fill={paper} />
            <path d="M128 131a12 12 0 0 0 24 0M140 39v-6" fill="none" />
            <path d="M121 83v17" opacity=".25" />
            {kind === 'off-duty' ? (
              <g className="di-quiet-detail">
                <path d="M200 31a24 24 0 1 0 29 29 23 23 0 0 1-29-29" fill={soft} />
                <path d="M71 48h12L71 60h12M91 29h15L91 44h15" fill="none" />
              </g>
            ) : (
              <g className="di-quiet-detail">
                <circle cx="184" cy="116" r="23" fill={ink} />
                <path d="m173 116 8 8 14-16" stroke={paper} strokeWidth="3" fill="none" />
              </g>
            )}
          </>
        ) : kind === 'rooms' ? (
          <>
            <rect x="67" y="56" width="146" height="88" rx="12" fill={paper} />
            <path d="M67 104h146v42H67z" fill={soft} />
            <rect x="79" y="82" width="49" height="23" rx="7" fill={paper} />
            <rect x="151" y="82" width="49" height="23" rx="7" fill={paper} />
            <path d="M67 144v12M213 144v12M64 121h151" />
            <g className="di-quiet-detail">
              <path d="M211 32h14M218 25v14M46 78h10M51 73v10" />
            </g>
          </>
        ) : kind === 'staff' ? (
          <>
            <rect x="87" y="45" width="106" height="112" rx="12" fill={paper} />
            <rect x="120" y="34" width="40" height="20" rx="7" fill={soft} />
            <circle cx="140" cy="87" r="16" fill={soft} />
            <path d="M112 129c0-31 56-31 56 0z" fill={soft} />
            <path d="M121 142h38" opacity=".3" />
            <g className="di-quiet-detail">
              <circle cx="203" cy="118" r="18" fill={paper} />
              <path d="M203 108v11l7 4" fill="none" />
            </g>
          </>
        ) : kind === 'search' ? (
          <g className="di-quiet-detail">
            <rect x="73" y="40" width="113" height="110" rx="10" fill={paper} />
            <path d="M92 67h53M92 82h35M92 97h28" opacity=".3" />
            <circle cx="169" cy="111" r="29" fill={soft} />
            <path d="m190 132 22 22M158 111h22" strokeWidth="5" />
          </g>
        ) : (
          <>
            <rect x="86" y="43" width="108" height="113" rx="12" fill={paper} />
            <rect x="117" y="33" width="46" height="20" rx="8" fill={soft} />
            <path d="m103 79 5 5 9-10m-14 31 5 5 9-10M130 80h43M130 106h33M103 133h45" fill="none" />
            <g className="di-quiet-detail">
              <circle cx="193" cy="135" r="23" fill={ink} />
              <path d="m182 135 8 8 14-16" stroke={paper} strokeWidth="3" fill="none" />
            </g>
          </>
        )}
        <circle cx="44" cy="128" r="3" fill={ink} opacity=".2" stroke="none" />
        <path d="M228 82h8M232 78v8" opacity=".3" />
      </g>
    </svg>
  );
}
