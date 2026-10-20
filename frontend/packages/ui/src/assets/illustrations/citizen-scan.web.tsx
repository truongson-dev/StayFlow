import { useId } from 'react';
import { useTheme, useThemeName } from 'tamagui';
import { checkinArtColors } from './checkin-colors';

/**
 * Original vector, based on the proportions and QR placement of the official
 * 2021/2024 card templates. All names, numbers and QR marks are illustrative.
 * Document pigments are intentionally fixed; the surrounding UI follows tokens.
 */
export function CitizenScanIllustration({
  compact,
  layout = 'block',
}: {
  compact: boolean;
  layout?: 'block' | 'inline' | 'fit';
}) {
  const id = `stayflow-citizen-${useId().replace(/:/g, '')}`;
  const theme = useTheme();
  const dark = useThemeName().startsWith('dark');
  const ink = dark ? theme.color.val : theme.primary.val;
  const palette = checkinArtColors(dark);
  const paper = theme.background.val;
  const muted = theme.muted.val;
  const ref = (name: string) => `url(#${id}-${name})`;

  // No timing/format information and an incomplete finder: never an identity payload.
  const qrModules = Array.from({ length: 21 * 21 }, (_, index) => {
    const x = (index % 21) + 2;
    const y = Math.floor(index / 21) + 2;
    const finder = (x <= 9 && y <= 9) || (x >= 15 && y <= 9) || (x <= 9 && y >= 15);
    return !finder && (x * 7 + y * 11 + x * y) % 5 < 2 ? `M${x} ${y}h1v1h-1z` : '';
  }).join('');
  const qr = (x: number, y: number, size: number) => (
    <g transform={`translate(${x} ${y}) scale(${size / 25})`}>
      <rect width="25" height="25" fill="#fff" />
      <g fill="#193e3b">
        <path d="M2 2h7v7H2zm1 1v5h5V3zm1 1h3v3H4zM16 2h7v7h-7zm1 1v5h5V3zm1 1h3v3h-3z" fillRule="evenodd" />
        <path d="M2 16h7v3H4v4H2zM6 21h3v2H6z" />
        <path d={qrModules} />
      </g>
    </g>
  );

  return (
    <svg
      viewBox="0 0 420 270"
      className={compact && layout === 'block' ? 'stayflow-citizen-compact' : undefined}
      data-checkin-scene="scan"
      data-checkin-layout={layout}
      aria-hidden="true"
      focusable="false"
      style={{
        width: '100%',
        height: layout === 'fit' ? '100%' : layout === 'inline' ? 40 : compact ? 168 : 248,
        display: 'block',
      }}
    >
      <defs>
        <linearGradient id={`${id}-document`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#d9ece0" />
          <stop offset=".5" stopColor="#fcf3d8" />
          <stop offset="1" stopColor="#c3e3d8" />
        </linearGradient>
        <linearGradient id={`${id}-skin`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={palette.skinLight} />
          <stop offset="1" stopColor={palette.skin} />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={palette.skySoft} />
          <stop offset="1" stopColor={palette.sky} />
        </linearGradient>
        <pattern id={`${id}-waves`} width="18" height="12" patternUnits="userSpaceOnUse">
          <path d="M-9 9Q0-5 9 9T27 9" fill="none" stroke="#649887" strokeWidth=".45" />
          <path d="M-9 12Q0-2 9 12T27 12" fill="none" stroke="#95b091" strokeWidth=".3" />
        </pattern>
        <clipPath id={`${id}-card-clip`}>
          <rect width="200" height="126" rx="7.4" />
        </clipPath>
        <clipPath id={`${id}-camera-clip`}>
          <rect x="246" y="48" width="104" height="157" rx="12" />
        </clipPath>
        <g id={`${id}-card`}>
          <rect width="200" height="126" rx="7.4" fill={ref('document')} />
          <g clipPath={ref('card-clip')}>
            <rect width="200" height="126" fill={ref('waves')} opacity=".42" />
            {[18, 25, 32, 39, 46].map((r) => (
              <circle key={r} cx="120" cy="77" r={r} fill="none" stroke="#afa76d" strokeWidth=".5" opacity=".23" />
            ))}
            <path d="m120 56 5 14 14-4-9 12 9 12-14-4-5 14-5-14-14 4 9-12-9-12 14 4z" fill="#bfb573" opacity=".12" />
            <path
              d="M124 14q-8 5-2 14l-2 6 8 8-6 7 8 10-3 9 9 14-3 10 5 7-2 13 9-8-5-8 3-8-8-10 3-9-7-14 2-11-7-11 4-8-8-8 2-9z"
              fill="#719f88"
              opacity=".18"
            />
            <g transform="translate(17 9)">
              <circle cx="12" cy="12" r="12" fill="#bd4643" />
              <path d="m12 4 1.9 5.5h5.8L15 13l1.8 5.5-4.8-3.4-4.8 3.4L9 13 4.3 9.5h5.8z" fill="#e8ce73" />
              <path d="M3 13q1 9 9 10 8-1 9-10m-15 8h12" fill="none" stroke="#e8ce73" strokeWidth="1.2" />
            </g>
            <g fontFamily="Arial, sans-serif" fill="#294d6b" textAnchor="middle">
              <text x="112" y="13" fontSize="5.9" fontWeight="700">
                CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
              </text>
              <text x="112" y="21" fontSize="5.2">
                Độc lập - Tự do - Hạnh phúc
              </text>
              <text x="112" y="28" fontSize="4.2">
                SOCIALIST REPUBLIC OF VIET NAM
              </text>
              <text x="112" y="35" fontSize="3.8">
                Independence - Freedom - Happiness
              </text>
              <text x="103" y="45" fill="#ad4146" fontSize="8" fontWeight="700">
                CĂN CƯỚC CÔNG DÂN
              </text>
              <text x="103" y="52" fontSize="4.7">
                Citizen Identity Card
              </text>
            </g>
            {qr(166, 39, 26)}
            <g transform="translate(13 42)">
              <rect width="42" height="61" rx="1" fill="#b6c9d0" />
              <path d="M2 61v-9q4-11 15-11h9q10 0 14 11v9" fill="#eff2ec" />
              <path d="m14 44 7 13 8-13-8-3z" fill="#c99b77" />
              <ellipse cx="21" cy="24" rx="12" ry="16" fill="#e6ba95" />
              <path d="M9 24V15Q9 3 22 4q15 1 12 17l-5-8-9 3-9-2z" fill="#3c463f" />
              <path
                d="M15 24h2m9 0h2m-12 9q5 3 10 0"
                stroke="#8a6355"
                strokeWidth="1"
                fill="none"
                strokeLinecap="round"
              />
              <path d="m12 48 9 12 9-12m-9 12v1" stroke="#ccd3c9" fill="none" />
            </g>
            <g fontFamily="Arial, sans-serif" fill="#2d4656" fontSize="4.7">
              <text x="64" y="65">
                Số / No.
              </text>
              <text x="90" y="65" fill="#a24042" fontWeight="700" fontSize="7">
                ••• ••• ••• •••
              </text>
              <text x="64" y="75">
                Họ và tên / Full name
              </text>
              <text x="64" y="83" fontWeight="700" fontSize="6.7">
                NGUYỄN VĂN MẪU
              </text>
              <text x="64" y="93">
                Ngày sinh / Date of birth
              </text>
              <text x="133" y="93" fontWeight="700">
                DD / MM / YYYY
              </text>
              <text x="64" y="102">
                Giới tính / Sex
              </text>
              <text x="125" y="102">
                Quốc tịch / Nationality
              </text>
              <text x="64" y="113">
                Nơi thường trú / Place of residence
              </text>
              <text x="15" y="113" fontSize="3.5">
                Có giá trị đến / Date of expiry
              </text>
              <text x="15" y="120" fontSize="4.5">
                DD / MM / YYYY
              </text>
              <text x="162" y="121" fill="#567865" fontSize="4.5" fontWeight="700">
                THẺ MẪU
              </text>
            </g>
          </g>
          <rect x=".5" y=".5" width="199" height="125" rx="7" fill="none" stroke="#93b8a4" />
        </g>
      </defs>
      <style>{`
        @keyframes stayflow-citizen-phone {0%,6%{transform:translate(66px,34px) rotate(12deg);opacity:0}23%,100%{transform:translate(0,0) rotate(0);opacity:1}}
        @keyframes stayflow-citizen-present {0%,18%{transform:translate(-34px,16px) rotate(-14deg) scale(.82)}43%,100%{transform:translate(0,0) rotate(-3deg) scale(1)}}
        @keyframes stayflow-citizen-zoom {0%,32%{transform:scale(.38) translate(-43px,28px)}55%,100%{transform:scale(1) translate(0,0)}}
        @keyframes stayflow-citizen-beam {0%,54%{opacity:0;transform:translateY(-20px)}58%{opacity:.7;transform:translateY(-20px)}76%{opacity:.7;transform:translateY(42px)}81%,100%{opacity:0;transform:translateY(42px)}}
        @keyframes stayflow-citizen-lock {0%,53%{opacity:.35}58%,100%{opacity:1}}
        @keyframes stayflow-citizen-success {0%,81%{opacity:0;transform:scale(.55)}90%,100%{opacity:1;transform:scale(1)}}
        .stayflow-citizen-phone{transform-origin:300px 136px;animation:stayflow-citizen-phone 4.8s ease-out both}
        .stayflow-citizen-present{transform-origin:104px 120px;animation:stayflow-citizen-present 4.8s ease-in-out both}
        .stayflow-citizen-zoom{transform-origin:298px 122px;animation:stayflow-citizen-zoom 4.8s ease-in-out both}
        .stayflow-citizen-beam{opacity:0;animation:stayflow-citizen-beam 4.8s linear both}
        .stayflow-citizen-lock{animation:stayflow-citizen-lock 4.8s ease-out both}
        .stayflow-citizen-success{transform-origin:349px 57px;animation:stayflow-citizen-success 4.8s ease-out both}
        @media(max-height:640px){.stayflow-citizen-compact{height:112px!important}}
        @media(prefers-reduced-motion:reduce){.stayflow-citizen-phone,.stayflow-citizen-present,.stayflow-citizen-zoom,.stayflow-citizen-beam,.stayflow-citizen-lock,.stayflow-citizen-success{animation:none}.stayflow-citizen-beam{opacity:0}}
      `}</style>
      <ellipse cx="210" cy="245" rx="178" ry="13" fill={ink} opacity=".06" />
      <circle cx="285" cy="127" r="108" fill={palette.halo} opacity=".7" />
      <circle cx="294" cy="125" r="84" fill="none" stroke={ink} strokeWidth=".7" strokeDasharray="2 7" opacity=".12" />

      {/* 2024 reverse: its QR belongs on the back, beside the chip. */}
      <g transform="translate(35 19) rotate(-5 64 36)">
        <rect width="114" height="72" rx="5" fill={ref('document')} stroke="#93b8a4" strokeWidth=".7" />
        <rect width="114" height="72" rx="5" fill={ref('waves')} opacity=".4" />
        <path d="M10 14h51m-51 6h43m-43 7h53m-53 6h39" stroke="#45665a" strokeWidth="1.6" opacity=".35" />
        <rect x="13" y="39" width="20" height="15" rx="3" fill="#c6b376" />
        <path d="M20 39v15m6-15v15m-13-8h20" stroke="#97824a" strokeWidth=".7" />
        {qr(78, 13, 26)}
        <path d="M10 62h91m-91 4h91" stroke="#45665a" strokeWidth="1" strokeDasharray="2 1" opacity=".35" />
        <text x="70" y="53" fontSize="5" fill="#45665a" fontFamily="Arial, sans-serif">
          2024
        </text>
      </g>

      <g className="stayflow-citizen-present">
        {/* Fingers behind the card, with a thumb visible at its bottom edge. */}
        <path
          d="M22 243v-32l-8-42q-3-12 8-15l26-7q11-2 15 9l20 53-12 34z"
          fill={ref('skin')}
          stroke="#b78d6d"
          strokeWidth=".8"
        />
        <g transform="translate(19 102)">
          <rect x="3" y="4" width="200" height="126" rx="8" fill={ink} opacity=".1" />
          <use href={`#${id}-card`} />
        </g>
        <path
          d="m47 238-7-34q-2-10 6-14 8-4 13 7l11 23 10 5-3 18"
          fill={ref('skin')}
          stroke="#b78d6d"
          strokeWidth=".8"
        />
        <path d="m46 197 3 9q1 4 5 2l2-1-4-11q-3-3-6 1" fill="#f7e7d7" opacity=".85" />
      </g>

      <path d="M216 110q10-24 25-28" fill="none" stroke={ink} strokeWidth="1.5" strokeDasharray="3 5" opacity=".35" />
      <path d="m237 79 5 2-2 6" fill="none" stroke={ink} strokeWidth="1.5" strokeLinecap="round" opacity=".35" />

      <g className="stayflow-citizen-phone">
        {/* Palm supports the phone; the thumb wraps its right edge. */}
        <path
          d="m299 252-21-50-12-23q-5-9 3-13 7-3 13 6l10 14 16-67q3-12 14-9l34 10q18 6 19 24l-6 61 9 47z"
          fill={ref('skin')}
          stroke="#b78d6d"
          strokeWidth=".8"
        />
        <rect x="235" y="27" width="125" height="212" rx="23" fill={ink} opacity=".08" transform="translate(3 4)" />
        <rect x="235" y="27" width="125" height="212" rx="23" fill={palette.blue} stroke={ink} strokeWidth="2.6" />
        <rect x="241" y="33" width="113" height="200" rx="18" fill={ref('glass')} stroke={ink} strokeOpacity=".15" />
        <rect x="279" y="39" width="38" height="5" rx="2.5" fill={ink} opacity=".4" />
        <circle cx="322" cy="41.5" r="2" fill={ink} opacity=".3" />
        <g clipPath={ref('camera-clip')}>
          <rect x="246" y="48" width="104" height="157" fill={ink} opacity=".06" />
          <g className="stayflow-citizen-zoom">
            <use href={`#${id}-card`} transform="translate(-47 22) scale(1.95)" />
          </g>
          <rect className="stayflow-citizen-beam" x="255" y="99" width="87" height="2" rx="1" fill={palette.coral} />
        </g>
        <path
          className="stayflow-citizen-lock"
          d="M260 105V93h12m53 0h12v12m-77 39v12h12m53 0h12v-12"
          fill="none"
          stroke="#258566"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="298" cy="216" r="7" fill="none" stroke={muted} strokeWidth="1.2" opacity=".45" />
        <path d="M284 227h28" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".4" />
        <path
          d="m369 207-15-54q-3-11-13-8-9 3-5 14l9 34-6 32 7 27h31"
          fill={ref('skin')}
          stroke="#b78d6d"
          strokeWidth=".8"
        />
        <path d="m339 151 3 12q1 4 5 3l3-1-3-13q-4-5-8-1" fill="#f7e7d7" opacity=".85" />
        <g className="stayflow-citizen-success">
          <circle cx="349" cy="57" r="19" fill={paper} />
          <circle cx="349" cy="57" r="15" fill={palette.success} />
          <path
            d="m341 57 5 5 11-12"
            fill="none"
            stroke={palette.white}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </g>
    </svg>
  );
}
