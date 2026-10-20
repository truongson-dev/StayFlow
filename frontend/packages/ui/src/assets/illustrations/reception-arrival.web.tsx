import { useTheme } from 'tamagui';
import { applicationColorCss as color } from '../../application-colors';

/** Decorative vector scene: guest declarations travel to a hotel desk. No data or interaction. */
export function ReceptionArrivalIllustration() {
  return (
    <svg
      viewBox="0 0 440 310"
      width="100%"
      aria-hidden="true"
      focusable="false"
      style={{
        display: 'block',
        width: '100%',
        height: 'auto',
        aspectRatio: '440 / 310',
        flexShrink: 0,
        maxWidth: 440,
      }}
    >
      <style>{`
        @keyframes arrival-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
        @keyframes arrival-travel { to { stroke-dashoffset: -32; } }
        .arrival-card { animation: arrival-float 5s ease-in-out infinite; }
        .arrival-key { animation: arrival-float 6s ease-in-out infinite reverse; }
        .arrival-path { animation: arrival-travel 4s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .arrival-card,.arrival-key,.arrival-path { animation: none; } }
      `}</style>
      <ellipse cx="223" cy="163" rx="166" ry="123" fill={color('desktopChartSurface')} opacity=".35" />
      <ellipse cx="224" cy="277" rx="169" ry="12" fill={color('desktopChartSurface')} opacity=".65" />
      <path
        className="arrival-path"
        d="M84 171 C110 267 352 250 349 109"
        fill="none"
        stroke={color('operationsAccentThemed')}
        strokeWidth="2"
        strokeDasharray="4 12"
        opacity=".4"
      />
      <g stroke={color('operationsAccentThemed')} strokeWidth="2" strokeLinejoin="round">
        <path d="M173 95 L248 62 L313 94 V268 H173Z" fill={color('desktopInfoIconSurface')} />
        <path d="M248 62 V268 H313 V94Z" fill={color('desktopChartSurface')} />
        <path d="M164 98 L248 60 L321 95" fill="none" strokeWidth="5" strokeLinecap="round" />
        {[112, 150, 188].map((y) => (
          <g key={y}>
            <rect x="189" y={y} width="18" height="22" rx="4" fill={color('surfaceWhite')} />
            <rect x="220" y={y} width="18" height="22" rx="4" fill={color('surfaceWhite')} />
            <rect x="268" y={y} width="24" height="22" rx="4" fill={color('surfaceWhite')} opacity=".7" />
          </g>
        ))}
        <path d="M197 268 V236 Q197 220 213 220 Q229 220 229 236 V268" fill={color('operationsAccentThemed')} />
        <path d="M180 268 H308" strokeWidth="5" strokeLinecap="round" />
      </g>
      <g className="arrival-card">
        <rect
          x="49"
          y="100"
          width="107"
          height="126"
          rx="16"
          fill={color('surfaceWhite')}
          stroke={color('desktopSelectionBorder')}
          strokeWidth="2"
        />
        <path d="M68 120 H136" stroke={color('desktopSelectionBorder')} strokeWidth="4" strokeLinecap="round" />
        <circle cx="82" cy="149" r="11" fill={color('desktopChartSurface')} />
        <path d="M67 176 Q82 150 97 176" fill={color('operationsAccentThemed')} opacity=".8" />
        <path
          d="M108 145 H136 M108 158 H127 M68 195 H137 M68 208 H113"
          stroke={color('desktopSelectionBorder')}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="147" cy="109" r="19" fill={color('operationsAccentThemed')} />
        <path
          d="M138 109 L144 115 L156 102"
          fill="none"
          stroke={color('surfaceWhite')}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g className="arrival-key" stroke={color('operationsAccentThemed')} strokeWidth="2">
        <rect
          x="326"
          y="164"
          width="51"
          height="77"
          rx="13"
          fill={color('surfaceWhite')}
          transform="rotate(12 350 200)"
        />
        <circle cx="352" cy="187" r="9" fill={color('desktopChartSurface')} />
        <path d="M352 196 V219 M352 214 H361" fill="none" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g fill={color('operationsAccentThemed')} opacity=".45">
        <circle cx="111" cy="66" r="4" />
        <circle cx="365" cy="135" r="4" />
        <path
          d="M336 57 V73 M328 65 H344 M123 250 V262 M117 256 H129"
          stroke={color('operationsAccentThemed')}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/** Original success blossom. One gentle entrance; reduced-motion users see the completed mark. */
export function ArrivalSuccessIllustration() {
  const theme = useTheme();
  return (
    <svg
      viewBox="0 0 180 112"
      width="180"
      height="112"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <style>{`
        @keyframes arrival-bloom { from { opacity: 0; transform: scale(.55) rotate(-12deg); } to { opacity: 1; transform: scale(1) rotate(0); } }
        @keyframes arrival-check { from { stroke-dashoffset: 50; } to { stroke-dashoffset: 0; } }
        .arrival-blossom { transform-origin: 90px 56px; animation: arrival-bloom 550ms cubic-bezier(.2,.8,.2,1) both; }
        .arrival-success-check { stroke-dasharray: 50; animation: arrival-check 300ms 200ms ease-out both; }
        @media (prefers-reduced-motion: reduce) { .arrival-blossom, .arrival-success-check { animation: none; } }
      `}</style>
      <g className="arrival-blossom" fill={theme.primary.val}>
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <ellipse key={angle} cx="90" cy="31" rx="18" ry="23" opacity=".13" transform={`rotate(${angle} 90 56)`} />
        ))}
        <circle cx="90" cy="56" r="29" />
        <circle cx="30" cy="38" r="4" opacity=".25" />
        <circle cx="150" cy="75" r="3" opacity=".3" />
        <path d="m145 26 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM32 75l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" opacity=".4" />
      </g>
      <path
        className="arrival-success-check"
        d="m77 56 9 9 18-19"
        stroke={theme.primaryForeground.val}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}
