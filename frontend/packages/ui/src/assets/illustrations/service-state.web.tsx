import { applicationColorCss as color } from '../../application-colors';

/** Decorative, locally drawn service scenes. Copy and actions belong to the caller. */
export function ServiceStateIllustration({
  kind,
  compact = true,
}: {
  kind: 'request' | 'cart' | 'shop' | 'success';
  compact?: boolean;
}) {
  const ink = color('operationsAccentThemed');
  const paper = 'var(--background)';
  const mint = color('desktopSuccessIconSurface');
  const gold = color('desktopCautionBorder');
  const coral = color('desktopWarningBorder');
  return (
    <svg
      viewBox="0 0 240 160"
      aria-hidden="true"
      focusable="false"
      style={{
        display: 'block',
        width: '100%',
        maxWidth: 240,
        height: compact ? 96 : 144,
        flexShrink: 1,
        alignSelf: 'center',
      }}
    >
      <style>{`
        @keyframes guest-scene-lift { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
        .guest-scene-detail { animation: guest-scene-lift 2.2s ease-in-out 2; }
        @media (prefers-reduced-motion: reduce) { .guest-scene-detail { animation: none; } }
      `}</style>
      <ellipse cx="120" cy="86" rx="91" ry="62" fill={color('desktopChartSurface')} opacity=".22" />
      <ellipse cx="119" cy="142" rx="78" ry="5" fill={ink} opacity=".1" />
      <g stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        {kind === 'request' ? (
          <>
            <g className="guest-scene-detail">
              <path d="M137 29H184L196 41V113H137Z" fill={paper} />
              <path d="M183 29V42H196" fill={mint} />
              <path d="M151 56H182M151 68H176M151 80H181" opacity=".45" />
              <circle cx="168" cy="104" r="15" fill={mint} />
              <path d="m161 104 5 5 9-10" />
            </g>
            <path d="M47 121a49 49 0 0 1 98 0Z" fill={gold} />
            <path d="M56 119a40 40 0 0 1 80-1" fill="none" stroke={paper} opacity=".6" />
            <path d="M95 68V61M86 61H104" />
            <rect x="40" y="121" width="111" height="12" rx="5" fill={ink} />
            <path d="M48 138H143" opacity=".35" />
          </>
        ) : kind === 'shop' ? (
          <>
            <path d="M52 75H188V139H52Z" fill={paper} />
            <path d="M47 75 60 42H180L193 75Z" fill={mint} />
            <path d="M76 43 70 75M102 43 100 75M129 43 131 75M155 43 163 75" opacity=".45" />
            <path d="M47 75q12 17 24 0 14 17 29 0 15 17 30 0 17 17 33 0 15 17 30 0" fill={mint} />
            <rect x="65" y="96" width="73" height="29" rx="4" fill={color('desktopInfoIconSurface')} />
            <path d="M78 118V104H89V118M104 118V99H119V118" fill={gold} />
            <path d="M150 139V94H177V139" fill={coral} />
            <path d="M170 114V120" />
            <path d="M45 140H195" />
          </>
        ) : (
          <>
            <path d="M69 62H170L179 132q1 8-8 8H68q-8 0-7-8Z" fill={paper} />
            <path d="M83 62V49q0-24 24-24t24 24V62" fill="none" />
            <path d="M70 63H168L172 90H66Z" fill={mint} stroke="none" />
            <path d="M151 64 158 132H178" fill={color('desktopChartSurface')} />
            <path d="M94 67V51q0-13 13-13t13 13V67" fill="none" opacity=".35" />
            {kind === 'success' ? (
              <g className="guest-scene-detail">
                <circle cx="157" cy="54" r="27" fill={ink} stroke={paper} strokeWidth="4" />
                <path d="m145 54 8 8 17-18" stroke={paper} strokeWidth="4" fill="none" />
                <path d="M193 38l8-5M190 71l9 4M160 15V8" stroke={gold} />
              </g>
            ) : (
              <g className="guest-scene-detail">
                <rect x="145" y="28" width="28" height="30" rx="5" fill={gold} transform="rotate(12 159 43)" />
                <path d="m156 28-4 12 5-2 4 4 3-12" fill={coral} />
                <path d="M186 54h9M191 49v10" stroke={coral} />
              </g>
            )}
            <path d="M87 113q21 18 40 0" fill="none" opacity=".55" />
          </>
        )}
        <path d="M35 91h8M39 87v8" stroke={coral} />
        <circle cx="204" cy="114" r="3" fill={gold} stroke="none" />
      </g>
    </svg>
  );
}
