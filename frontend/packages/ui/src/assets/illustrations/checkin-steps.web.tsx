import { useId } from 'react';
import { useTheme, useThemeName } from 'tamagui';
import { CitizenScanIllustration } from './citizen-scan.web';
import { checkinArtColors } from './checkin-colors';

type CheckinScene =
  | 'dates'
  | 'purpose'
  | 'room'
  | 'channel'
  | 'scan'
  | 'introduction'
  | 'identity'
  | 'contact'
  | 'party'
  | 'handoff'
  | 'reception';

/** Original instructional vectors. Each scene performs one action and settles in 4.5s. */
export function CheckinStepIllustration({
  scene,
  compact = true,
  layout = 'block',
}: {
  scene: CheckinScene;
  compact?: boolean;
  layout?: 'block' | 'inline' | 'fit';
}) {
  const id = `stayflow-step-${useId().replace(/:/g, '')}`;
  const theme = useTheme();
  const dark = useThemeName().startsWith('dark');
  const ink = dark ? theme.color.val : theme.primary.val;
  const palette = checkinArtColors(dark);
  const paper = theme.background.val;
  const muted = theme.muted.val;
  const paints = {
    sky: `url(#${id}-sky)`,
    coral: `url(#${id}-coral)`,
    gold: `url(#${id}-gold)`,
    mint: `url(#${id}-mint)`,
    violet: `url(#${id}-violet)`,
    skin: `url(#${id}-skin)`,
  };
  const check = (x: number, y: number, className?: string) => (
    <g transform={`translate(${x} ${y})`}>
      <g className={className}>
        <circle r="12" fill={paper} />
        <circle r="9" fill={palette.success} />
        <path
          d="m-4 0 3 3 6-7"
          fill="none"
          stroke={palette.white}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </g>
  );
  const qr = (x: number, y: number, size: number) => (
    <g transform={`translate(${x} ${y}) scale(${size / 30})`} fill={palette.detail}>
      <rect width="30" height="30" rx="2" fill={palette.white} />
      <path d="M3 3h8v8H3zm2 2v4h4V5zm14-2h8v8h-8zm2 2v4h4V5z" fillRule="evenodd" />
      <path d="M3 19h8v3H6v5H3zm11-16h2v3h-2zm0 6h2v7h-2zM3 14h3v2H3zm6 0h3v3H9zm10 0h3v4h-3zm5 0h3v2h-3zm-10 5h3v4h-3zm6 2h3v6h-3zm5-2h2v3h-2zm-11 6h3v2h-3zM8 25h3v2H8z" />
    </g>
  );
  if (scene === 'scan') return <CitizenScanIllustration compact={compact} layout={layout} />;
  return (
    <svg
      viewBox="0 0 320 190"
      className={compact && layout === 'block' ? 'stayflow-step-compact' : undefined}
      data-checkin-scene={scene}
      data-checkin-layout={layout}
      aria-hidden="true"
      focusable="false"
      style={{
        width: '100%',
        height: layout === 'fit' ? '100%' : layout === 'inline' ? 40 : compact ? 112 : 174,
        display: 'block',
      }}
    >
      <defs>
        {(
          [
            ['sky', palette.skySoft, palette.sky],
            ['coral', palette.coralSoft, palette.coral],
            ['gold', palette.goldSoft, palette.gold],
            ['mint', palette.mintSoft, palette.mint],
            ['violet', palette.violetSoft, palette.violet],
            ['skin', palette.skinLight, palette.skin],
          ] as const
        ).map(([name, start, end]) => (
          <linearGradient key={name} id={`${id}-${name}`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor={start} />
            <stop offset="1" stopColor={end} />
          </linearGradient>
        ))}
      </defs>
      <style>{`
        @keyframes stayflow-step-flip {0%,12%{transform:scaleY(1);opacity:1}32%{transform:scaleY(.12);opacity:1}42%,100%{transform:scaleY(0);opacity:0}}
        @keyframes stayflow-step-range {0%,28%{transform:scaleX(0)}49%,100%{transform:scaleX(1)}}
        @keyframes stayflow-step-pop {0%,50%{transform:scale(0)}62%{transform:scale(1.2)}72%,100%{transform:scale(1)}}
        @keyframes stayflow-step-case {0%,8%{transform:translate(-76px,0) rotate(-14deg)}44%{transform:translate(7px,0) rotate(3deg)}58%,100%{transform:translate(0,0) rotate(0)}}
        @keyframes stayflow-step-plane {0%,12%{transform:translate(-90px,26px) rotate(-12deg);opacity:0}25%{opacity:1}64%,100%{transform:translate(0,0) rotate(0);opacity:1}}
        @keyframes stayflow-step-door {0%,18%{transform:scaleX(1) skewY(0)}57%,100%{transform:scaleX(.3) skewY(9deg)}}
        @keyframes stayflow-step-light {0%,30%{opacity:.12}58%,100%{opacity:.9}}
        @keyframes stayflow-step-route {0%,18%{stroke-dashoffset:115}56%,100%{stroke-dashoffset:0}}
        @keyframes stayflow-step-phone {0%,14%{transform:translate(52px,24px) rotate(12deg);opacity:.2}44%{transform:translate(-4px,0) rotate(-2deg);opacity:1}58%,100%{transform:translate(0,0) rotate(0);opacity:1}}
        @keyframes stayflow-step-join-left {0%,12%{transform:translate(-65px,16px) rotate(-9deg);opacity:0}42%,100%{transform:translate(0,0) rotate(0);opacity:1}}
        @keyframes stayflow-step-join-right {0%,28%{transform:translate(65px,16px) rotate(9deg);opacity:0}58%,100%{transform:translate(0,0) rotate(0);opacity:1}}
        @keyframes stayflow-step-present {0%,10%{transform:translate(-44px,20px) rotate(-12deg)}50%,100%{transform:translate(0,0) rotate(0)}}
        @keyframes stayflow-step-pen {0%,14%{transform:translate(57px,-27px) rotate(-14deg)}47%{transform:translate(9px,10px) rotate(3deg)}62%,100%{transform:translate(0,0) rotate(0)}}
        @keyframes stayflow-step-pin {0%,12%{transform:translateY(-48px) scale(.6);opacity:0}37%{transform:translateY(5px) scale(1.1);opacity:1}52%,100%{transform:translateY(0) scale(1);opacity:1}}
        @keyframes stayflow-step-introduce {0%,8%{transform:translate(-38px,12px);opacity:0}38%,100%{transform:translate(0,0);opacity:1}}
        @keyframes stayflow-step-wave {0%,18%{transform:rotate(20deg)}33%{transform:rotate(-16deg)}46%{transform:rotate(15deg)}58%{transform:rotate(-8deg)}72%,100%{transform:rotate(0)}}
        @keyframes stayflow-step-profile {0%,12%{transform:translate(54px,14px) rotate(9deg);opacity:0}43%{transform:translate(-4px,0) rotate(-2deg);opacity:1}58%,100%{transform:translate(0,0) rotate(0);opacity:1}}
        @keyframes stayflow-step-reader {0%,19%{transform:translate(24px,20px) rotate(19deg);opacity:.3}45%,100%{transform:translate(0,0) rotate(0);opacity:1}}
        @keyframes stayflow-step-reception-ray {0%,47%{opacity:0}52%,75%{opacity:.2}82%,100%{opacity:0}}
        @keyframes stayflow-step-reception-sweep {0%,48%{opacity:0;transform:translateY(0)}53%{opacity:.85;transform:translateY(0)}75%{opacity:.85;transform:translateY(25px)}82%,100%{opacity:0;transform:translateY(25px)}}
        @keyframes stayflow-step-reception-done {0%,78%{opacity:0;transform:scale(.6)}90%,100%{opacity:1;transform:scale(1)}}
        @keyframes stayflow-step-firework {0%{opacity:0;transform:scale(.18) rotate(-12deg)}18%{opacity:1}62%{opacity:.9;transform:scale(1) rotate(5deg)}100%{opacity:0;transform:scale(1.18) rotate(10deg)}}
        @keyframes stayflow-step-response {0%,51%{opacity:0;transform:translateY(18px)}69%,100%{opacity:1;transform:translateY(0)}}
        .stayflow-step-flip{transform-origin:160px 51px;opacity:0;animation:stayflow-step-flip 4.5s ease-in-out both}
        .stayflow-step-range{transform-origin:115px 112px;animation:stayflow-step-range 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-pop{transform-box:fill-box;transform-origin:center;animation:stayflow-step-pop 4.5s ease-out both}
        .stayflow-step-case{transform-origin:174px 147px;animation:stayflow-step-case 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-plane{transform-origin:233px 42px;animation:stayflow-step-plane 4.5s ease-in-out both}
        .stayflow-step-door{transform-origin:97px 34px;transform:scaleX(.3) skewY(9deg);animation:stayflow-step-door 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-light{animation:stayflow-step-light 4.5s ease-out both}
        .stayflow-step-route{stroke-dasharray:115;animation:stayflow-step-route 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-phone{transform-origin:256px 142px;animation:stayflow-step-phone 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-join-left{transform-origin:78px 105px;animation:stayflow-step-join-left 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-join-right{transform-origin:242px 105px;animation:stayflow-step-join-right 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-present{transform-origin:89px 129px;animation:stayflow-step-present 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-pen{transform-origin:207px 120px;animation:stayflow-step-pen 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-pin{transform-origin:103px 109px;animation:stayflow-step-pin 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-introduce{animation:stayflow-step-introduce 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-wave{transform-box:view-box;transform-origin:139px 116px;animation:stayflow-step-wave 4.5s ease-in-out both}
        .stayflow-step-profile{transform-origin:231px 112px;animation:stayflow-step-profile 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-reader{transform-origin:159px 103px;animation:stayflow-step-reader 4.5s cubic-bezier(.2,.8,.2,1) both}
        .stayflow-step-reception-ray{opacity:0;animation:stayflow-step-reception-ray 4.5s ease-out both}
        .stayflow-step-reception-sweep{opacity:0;animation:stayflow-step-reception-sweep 4.5s linear both}
        .stayflow-step-reception-done{transform-box:fill-box;transform-origin:center;animation:stayflow-step-reception-done 4.5s ease-out both}
        .stayflow-step-firework{transform-box:fill-box;transform-origin:center;opacity:0;animation:stayflow-step-firework 3.6s cubic-bezier(.16,.75,.32,1) both}
        .stayflow-step-response{animation:stayflow-step-response 4.5s ease-out both}
        @media(max-height:640px){.stayflow-step-compact{height:64px!important}}
        @media(prefers-reduced-motion:reduce){[class^="stayflow-step-"]{animation:none!important}}
      `}</style>
      <ellipse cx="160" cy="170" rx="122" ry="9" fill={ink} opacity=".07" />
      <circle cx="170" cy="91" r="76" fill={palette.halo} opacity=".6" />
      {scene === 'dates' && (
        <>
          <path d="M50 101h18m184-51h15m-8-7v14" stroke={ink} strokeWidth="2" strokeLinecap="round" opacity=".28" />
          <rect x="82" y="34" width="160" height="130" rx="13" fill={ink} opacity=".08" transform="translate(3 4)" />
          <rect x="82" y="34" width="160" height="130" rx="13" fill={palette.surface} stroke={ink} strokeWidth="2.3" />
          <path d="M82 61V47q0-13 13-13h134q13 0 13 13v14z" fill={palette.coral} opacity="1" />
          <path d="M104 27v17m112-17v17M83 61h158" stroke={palette.gold} strokeWidth="3" strokeLinecap="round" />
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3, 4, 5, 6].map((col) => (
              <text
                key={`${row}-${col}`}
                x={102 + col * 20}
                y={85 + row * 20}
                fill={muted}
                fontFamily="Arial,sans-serif"
                fontSize="8"
                textAnchor="middle"
              >
                {1 + row * 7 + col}
              </text>
            )),
          )}
          <g className="stayflow-step-range">
            <rect x="114" y="94" width="99" height="20" rx="10" fill={palette.mint} opacity=".5" />
            <circle cx="124" cy="104" r="9" fill={palette.success} />
            <circle cx="203" cy="104" r="9" fill={palette.success} />
            <text x="124" y="107" fontSize="8" textAnchor="middle" fill={palette.white} fontFamily="Arial,sans-serif">
              9
            </text>
            <text x="203" y="107" fontSize="8" textAnchor="middle" fill={palette.white} fontFamily="Arial,sans-serif">
              13
            </text>
          </g>
          <g className="stayflow-step-flip">
            <path d="M84 62h156v91q0 9-9 9H93q-9 0-9-9z" fill={palette.surface} stroke={ink} strokeOpacity=".18" />
            <text
              x="161"
              y="122"
              textAnchor="middle"
              fill={ink}
              fontSize="48"
              fontWeight="700"
              fontFamily="Arial,sans-serif"
            >
              8
            </text>
            <path d="M98 142h127" stroke={ink} strokeWidth="2" opacity=".15" />
          </g>
          {check(237, 149, 'stayflow-step-pop')}
        </>
      )}
      {scene === 'purpose' && (
        <>
          <path
            d="M52 161V78m0 22q-20-31-33-14 11 16 33 14m0-2q15-35 33-17-10 18-33 17m0-3q-3-31-20-27-6 15 20 27"
            fill={palette.mint}
            fillOpacity=".8"
            stroke={palette.success}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M233 73q-34-27-84-11"
            fill="none"
            stroke={ink}
            strokeWidth="1.5"
            strokeDasharray="3 5"
            opacity=".3"
          />
          <g className="stayflow-step-plane">
            <path
              d="m220 48-27-9 5-6 28 4 16-18q5-5 9-2 4 4-1 9l-16 17 7 27-7 5-12-25-9 6-11-2 3-5z"
              fill={palette.white}
              stroke={palette.detail}
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
          <g className="stayflow-step-case">
            <path d="M142 58V43q0-9 9-9h30q9 0 9 9v15" fill="none" stroke={ink} strokeWidth="4" />
            <rect x="124" y="55" width="85" height="105" rx="16" fill={palette.blue} stroke={ink} strokeWidth="2.5" />
            <rect x="130" y="61" width="73" height="93" rx="11" fill={paints.sky} />
            <path d="M146 71v64m40-64v64" stroke={ink} strokeWidth="3" opacity=".27" strokeLinecap="round" />
            <path d="M131 89h72" stroke={ink} opacity=".13" />
            <rect
              x="151"
              y="95"
              width="32"
              height="26"
              rx="4"
              fill={palette.goldSoft}
              stroke={ink}
              strokeWidth="1"
              transform="rotate(-9 167 108)"
            />
            <path d="m157 108 7 5 12-12" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />
            <circle cx="140" cy="164" r="4" fill={palette.detail} />
            <circle cx="194" cy="164" r="4" fill={palette.detail} />
          </g>
          <circle cx="270" cy="116" r="16" fill={palette.gold} opacity=".9" />
          <path
            d="M270 93v-6m24 29h6m-47-17-5-5"
            stroke={palette.gold}
            strokeWidth="2"
            opacity=".8"
            strokeLinecap="round"
          />
        </>
      )}
      {scene === 'room' && (
        <>
          <path
            d="M70 164V42a14 14 0 0 1 14-14h143a14 14 0 0 1 14 14v122"
            fill={palette.surface}
            stroke={ink}
            strokeWidth="2.5"
          />
          <rect x="96" y="35" width="132" height="128" rx="4" fill={paints.gold} />
          <path className="stayflow-step-light" d="M162 49h30l16 29h-62z" fill={palette.gold} opacity=".12" />
          <path d="M177 36v16m-8 0h16" stroke={ink} strokeWidth="2" />
          <rect x="145" y="99" width="72" height="49" rx="5" fill={palette.surface} stroke={ink} strokeWidth="1.7" />
          <rect x="151" y="92" width="60" height="17" rx="4" fill={palette.surface} stroke={ink} strokeWidth="1.5" />
          <path d="M151 111h60m-62 37v8m64-8v8" stroke={ink} strokeWidth="2" />
          <rect x="156" y="96" width="20" height="11" rx="3" fill={palette.mint} opacity=".9" />
          <rect x="187" y="96" width="20" height="11" rx="3" fill={palette.mint} opacity=".9" />
          <path d="M151 122h60v20h-60z" fill={palette.blue} opacity=".85" />
          {/* The floor lies behind the opening leaf throughout its swing. */}
          <path d="M58 165h202" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <g className="stayflow-step-door">
            <rect x="97" y="35" width="130" height="128" rx="3" fill={palette.coralSoft} stroke={ink} strokeWidth="2" />
            <rect
              x="109"
              y="46"
              width="106"
              height="105"
              rx="2"
              fill={paints.coral}
              stroke={ink}
              strokeWidth=".8"
              strokeOpacity=".2"
            />
            <rect x="177" y="72" width="28" height="16" rx="4" fill={palette.gold} />
            <text x="191" y="83" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="8" fill={palette.detail}>
              201
            </text>
            <path d="M199 106h11" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          </g>
          <path
            d="M271 160v-32m0 12q-18-9-14-19 17 1 14 19m0 2q16-8 16-18-14-1-16 18"
            stroke={palette.success}
            strokeWidth="2"
            fill={palette.mint}
            fillOpacity=".85"
          />
          <path d="M260 153h23l-4 15h-15z" fill={palette.coral} opacity="1" />
        </>
      )}
      {scene === 'channel' && (
        <>
          <rect x="33" y="48" width="129" height="96" rx="10" fill={palette.surface} stroke={ink} strokeWidth="2" />
          <path d="M34 70h127" stroke={ink} strokeWidth="1.5" opacity=".25" />
          {[44, 53, 62].map((x) => (
            <circle
              key={x}
              cx={x}
              cy="59"
              r="2"
              fill={[palette.coral, palette.gold, palette.mint][[44, 53, 62].indexOf(x)]}
              opacity="1"
            />
          ))}
          <rect x="44" y="80" width="38" height="51" rx="5" fill={paints.gold} />
          <path
            d="M51 121v-28h24v28m-17-1v-8h10v8m-11-21h2m7 0h2m-11 6h2m7 0h2"
            fill="none"
            stroke={ink}
            strokeWidth="1.6"
          />
          <path d="M93 86h54m-54 9h43m-43 9h38" stroke={muted} strokeWidth="2.5" strokeLinecap="round" opacity=".5" />
          <rect x="93" y="116" width="53" height="13" rx="6.5" fill={palette.coral} opacity=".9" />
          <path
            className="stayflow-step-route"
            d="M171 106h20q15 0 15-15V80h23"
            fill="none"
            stroke={palette.blue}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="m221 74 8 6-8 6"
            stroke={palette.blue}
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <g className="stayflow-step-phone">
            <rect x="231" y="27" width="68" height="133" rx="14" fill={palette.blue} stroke={ink} strokeWidth="2.5" />
            <path d="M253 36h25m-25 114h25" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".4" />
            <rect x="240" y="48" width="50" height="89" rx="7" fill={paints.mint} />
            <rect x="247" y="57" width="36" height="21" rx="4" fill={palette.goldSoft} stroke={ink} strokeWidth="1" />
            <path d="M253 86h24m-24 7h18" stroke={muted} strokeWidth="2" strokeLinecap="round" opacity=".5" />
            {check(265, 119, 'stayflow-step-pop')}
          </g>
        </>
      )}
      {scene === 'introduction' && (
        <>
          <path
            d="M197 40q23 1 37 20m-50 71q-11 22-32 29"
            fill="none"
            stroke={ink}
            strokeWidth="1.2"
            strokeDasharray="2 5"
            opacity=".2"
          />
          <g className="stayflow-step-introduce">
            <path d="M65 161v-32q2-31 35-36h22q28 6 33 36v32z" fill={palette.surface} stroke={ink} strokeWidth="2" />
            <path d="M72 157v-26q2-28 29-32h20q24 5 27 31v27z" fill={paints.sky} />
            <path d="M100 87v11q11 14 23 0V87" fill={paints.skin} stroke={ink} strokeWidth="1.6" />
            <path
              d="m96 98 15 18-8 6-13-18m37-6-16 18 8 6 14-18"
              fill={palette.surface}
              stroke={ink}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path d="M111 118v38m-28-25v27" stroke={ink} strokeWidth="1.2" opacity=".3" />
            <ellipse cx="112" cy="67" rx="21" ry="25" fill={paints.skin} stroke={ink} strokeWidth="1.6" />
            <ellipse cx="112" cy="69" rx="17" ry="21" fill={palette.skinLight} opacity=".45" />
            <path d="M91 64V52q2-20 23-20 23 1 24 23l-6 13-4-17q-13 10-30 5l-4 12z" fill={palette.hair} opacity="1" />
            <path d="M104 68h1m14 0h1" stroke={palette.detail} strokeWidth="2.6" strokeLinecap="round" />
            <path
              d="m111 71-2 5h4m-8 3q7 8 14 0"
              fill="none"
              stroke={palette.detail}
              strokeWidth="1.3"
              strokeLinecap="round"
              opacity=".7"
            />
            <g className="stayflow-step-wave">
              <path
                d="M139 108q-8 0-8 8t8 8l6 4q5 2 9-6l11-21 9-19-14-5-9 20-10 15z"
                fill={paints.skin}
                stroke={ink}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="m141 118 13-22 6-13 5 2-8 21-13 22z" fill={palette.skinLight} opacity=".55" />
              <path
                d="m159 80-4-11-4-9q-2-4 1-6 3-1 5 3l3 5-2-20q0-4 3-4 3 0 3 4l2 15 2-19q0-4 3-4 3 1 3 4l-1 19 5-15q1-4 4-3 3 1 2 5l-4 17 5-8q2-3 5-1 2 2 0 5l-9 18-11 8z"
                fill={paints.skin}
                stroke={ink}
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path d="m164 65 9-1m-8 5 8-1" stroke={ink} strokeWidth="1" opacity=".25" strokeLinecap="round" />
            </g>
            <path d="M131 108q8-7 16 2l-1 12q-8 5-15-3z" fill={paints.sky} />
          </g>
          <g className="stayflow-step-profile">
            <rect x="194" y="73" width="77" height="88" rx="12" fill={ink} opacity=".08" transform="translate(3 4)" />
            <rect x="194" y="73" width="77" height="88" rx="12" fill={palette.surface} stroke={ink} strokeWidth="2" />
            <rect x="200" y="79" width="65" height="76" rx="8" fill={paints.violet} />
            <circle cx="233" cy="99" r="9" fill={palette.skin} opacity="1" />
            <path d="M220 119q13-23 26 0" fill={palette.coral} opacity="1" />
            <path d="M213 133h40m-34 9h28" stroke={muted} strokeWidth="2.3" strokeLinecap="round" opacity=".4" />
          </g>
          <g transform="translate(53 62)">
            <g className="stayflow-step-pop">
              <path
                d="M-21-15h27q9 0 9 9v9q0 9-9 9H-8l-10 8 1-8h-4q-9 0-9-9v-9q0-9 9-9z"
                fill={palette.goldSoft}
                stroke={ink}
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              {[-16, -7, 2].map((x) => (
                <circle key={x} cx={x} cy="-1" r="2" fill={ink} opacity=".5" />
              ))}
            </g>
          </g>
        </>
      )}
      {scene === 'identity' && (
        <>
          <rect x="90" y="31" width="127" height="131" rx="12" fill={ink} opacity=".08" transform="rotate(-7 153 96)" />
          <rect x="80" y="23" width="137" height="139" rx="12" fill={palette.surface} stroke={ink} strokeWidth="2" />
          <rect x="89" y="32" width="119" height="121" rx="7" fill={paints.violet} />
          <rect x="124" y="18" width="51" height="17" rx="7" fill={palette.gold} stroke={ink} strokeWidth="1.7" />
          <circle cx="111" cy="60" r="10" fill={palette.skin} opacity="1" />
          <path d="M98 83q13-23 26 0" fill={palette.blue} opacity="1" />
          <path
            d="M138 54h53m-53 9h42m-42 15h47"
            stroke={muted}
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity=".45"
          />
          <path d="M102 97h92m-92 17h92m-92 18h57" stroke={ink} strokeWidth="1.5" opacity=".18" />
          <path
            className="stayflow-step-route"
            d="M104 111q8-13 12 0t12 0q9-9 13 0t12 0"
            fill="none"
            stroke={ink}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <g className="stayflow-step-pen">
            <path
              d="m200 120 42-66q4-7 11-3 6 5 2 11l-42 66-14 9z"
              fill={palette.coralSoft}
              stroke={ink}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="m244 55 9 6-39 61-9-6z" fill={palette.coral} opacity="1" />
            <path d="m200 120 13 8-14 9z" fill={palette.detail} opacity="1" />
            <path d="m241 69 5 3-23 36" stroke={ink} strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </g>
          {check(209, 150, 'stayflow-step-pop')}
        </>
      )}
      {scene === 'contact' && (
        <>
          <g transform="rotate(-6 101 123)">
            <rect x="35" y="77" width="131" height="77" rx="11" fill={palette.surface} stroke={ink} strokeWidth="2" />
            <rect x="42" y="84" width="117" height="63" rx="7" fill={paints.mint} />
            <path
              d="m44 142 21-15 26 10 27-28 38 12m-113-15 35 6 15-17 29 6 34-14"
              stroke={palette.blue}
              strokeWidth="3"
              fill="none"
              opacity=".9"
            />
            <path d="M64 86v59m47-60v60m-68-24h113" stroke={palette.gold} strokeWidth="1.1" opacity=".8" />
          </g>
          <g className="stayflow-step-pin">
            <ellipse cx="102" cy="125" rx="22" ry="7" fill={ink} opacity=".13" />
            <path
              d="M103 120q-25-26-25-42a25 25 0 1 1 50 0q0 16-25 42z"
              fill={palette.coral}
              stroke={ink}
              strokeWidth="2"
            />
            <path d="M103 113q-18-21-18-35a18 18 0 1 1 36 0q0 14-18 35z" fill={palette.coralSoft} opacity=".8" />
            <circle cx="103" cy="77" r="8" fill={palette.surface} stroke={ink} strokeWidth="1.5" />
          </g>
          <path
            className="stayflow-step-route"
            d="M168 118h16q10 0 10-10V93h29"
            fill="none"
            stroke={ink}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <g className="stayflow-step-phone">
            <rect x="218" y="28" width="70" height="135" rx="15" fill={palette.blue} stroke={ink} strokeWidth="2.5" />
            <path d="M242 37h24m-24 116h24" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".4" />
            <rect x="226" y="49" width="54" height="92" rx="7" fill={paints.sky} />
            <circle cx="253" cy="74" r="14" fill={palette.surface} stroke={ink} strokeWidth="1" />
            <path d="m247 65-3 3q-2 3 4 9t9 4l3-3-5-4-3 2-4-4 2-3z" fill={palette.success} />
            <path d="M237 99h32m-32 8h25" stroke={muted} strokeWidth="2" opacity=".5" strokeLinecap="round" />
            {check(253, 126, 'stayflow-step-pop')}
          </g>
        </>
      )}
      {scene === 'party' && (
        <>
          <path d="M83 102h155" stroke={ink} strokeWidth="2" strokeDasharray="3 5" opacity=".22" />
          {[42, 124, 206].map((x, index) => (
            <g
              key={x}
              className={index === 0 ? 'stayflow-step-join-left' : index === 2 ? 'stayflow-step-join-right' : undefined}
            >
              <rect
                x={x}
                y={index === 1 ? 37 : 50}
                width="72"
                height="105"
                rx="14"
                fill={palette.surface}
                stroke={ink}
                strokeWidth="2"
              />
              <rect
                x={x + 6}
                y={index === 1 ? 43 : 56}
                width="60"
                height="93"
                rx="10"
                fill={[paints.coral, paints.sky, paints.gold][index]}
              />
              {/* Neck overlaps both the head and the closed shoulder silhouette. */}
              <rect
                x={x + 31}
                y={index === 1 ? 82 : 95}
                width="10"
                height="17"
                rx="3"
                fill={[palette.skinDeep, palette.skin, palette.skinLight][index]}
              />
              <circle
                cx={x + 36}
                cy={index === 1 ? 71 : 84}
                r="14"
                fill={[palette.skinDeep, palette.skin, palette.skinLight][index]}
                opacity="1"
              />
              <path
                d={`M${x + 23} ${index === 1 ? 69 : 82}q1-14 13-14 14 0 14 15l-7-7q-8 5-14 0z`}
                fill={palette.hair}
              />
              <path
                d={`M${x + 31} ${index === 1 ? 73 : 86}h1m8 0h1m-11 5q5 5 10 0`}
                fill="none"
                stroke={palette.detail}
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <path
                d={`M${x + 16} ${index === 1 ? 113 : 126}v-8q0-17 20-17t20 17v8z`}
                fill={[palette.violet, palette.blue, palette.mint][index]}
              />
              <path
                d={`M${x + 23} ${index === 1 ? 126 : 139}h26`}
                stroke={muted}
                strokeWidth="3"
                strokeLinecap="round"
                opacity=".4"
              />
              {check(x + 61, index === 1 ? 45 : 58, 'stayflow-step-pop')}
            </g>
          ))}
        </>
      )}
      {scene === 'reception' && (
        <>
          {/* Decorative, one-shot celebration stays outside the reader and phone QR. */}
          {[
            { x: 25, y: 57, radius: 19, color: palette.coral, delay: '.1s' },
            { x: 169, y: 29, radius: 24, color: palette.gold, delay: '.4s' },
            { x: 290, y: 40, radius: 20, color: palette.success, delay: '.7s' },
          ].map(({ x, y, radius, color, delay }) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <g className="stayflow-step-firework" style={{ animationDelay: delay }}>
                {Array.from({ length: 8 }, (_, index) => {
                  const angle = (index * Math.PI) / 4;
                  return (
                    <path
                      key={index}
                      d={`M${Math.cos(angle) * radius * 0.48} ${Math.sin(angle) * radius * 0.48}L${Math.cos(angle) * radius} ${Math.sin(angle) * radius}`}
                      fill="none"
                      stroke={color}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  );
                })}
                <circle r="3" fill={color} />
              </g>
            </g>
          ))}
          <g opacity=".75">
            <path d="m18 108 3-7 3 7 7 3-7 3-3 7-3-7-7-3z" fill={palette.gold} />
            <path d="m294 96 2-5 2 5 5 2-5 2-2 5-2-5-5-2z" fill={palette.coral} />
            <circle cx="142" cy="43" r="2.5" fill={palette.success} />
            <circle cx="274" cy="18" r="2" fill={palette.gold} />
          </g>
          <g className="stayflow-step-present">
            <rect x="44" y="26" width="83" height="139" rx="16" fill={palette.blue} stroke={ink} strokeWidth="2.5" />
            <path d="M70 37h29m-26 117h23" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".4" />
            <rect x="53" y="53" width="65" height="88" rx="8" fill={paints.sky} />
            {qr(67, 75, 38)}
            <path d="M72 129h27" stroke={muted} strokeWidth="2" strokeLinecap="round" opacity=".4" />
          </g>
          <path className="stayflow-step-reception-ray" d="m146 88-38-13v38l38-12z" fill={palette.success} />
          <rect
            className="stayflow-step-reception-sweep"
            x="67"
            y="79"
            width="38"
            height="1.8"
            rx=".9"
            fill={palette.coral}
          />
          <g className="stayflow-step-reader">
            <path
              d="m183 144-25-23q-7-7-1-12 6-4 11 2l23 17"
              fill={paints.skin}
              stroke={ink}
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            <path d="m173 126 10 12 4-6-14-12z" fill={ink} opacity=".14" />
            <path
              d="m155 101 19 18q3 3 0 6l-4 4-23-23z"
              fill={palette.violet}
              stroke={ink}
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            <path d="m157 106 12 15-3 2-15-16z" fill={ink} opacity=".25" />
            <path
              d="m138 83 27 3 5 18-29 3q-7-11-3-24z"
              fill={palette.violetSoft}
              stroke={ink}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="m143 89 17 2 2 9-19 1z" fill={palette.blue} opacity="1" />
            <path d="M140 86v16" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
          </g>
          <circle cx="240" cy="38" r="14" fill={palette.skin} opacity="1" />
          <path d="M216 71q24-32 48 0" fill={palette.coral} opacity="1" />
          <rect x="193" y="71" width="91" height="66" rx="10" fill={palette.violetSoft} stroke={ink} strokeWidth="2" />
          <rect x="202" y="80" width="73" height="46" rx="6" fill={paints.mint} />
          <g className="stayflow-step-reception-done">
            {check(239, 104)}
            <path d="M224 121h29" stroke={ink} strokeWidth="2" strokeLinecap="round" opacity=".3" />
          </g>
          <path d="M186 148h110" stroke={palette.coral} strokeWidth="4" strokeLinecap="round" />
          <path d="M209 137v10m62-10v10" stroke={ink} strokeWidth="2" opacity=".3" />
        </>
      )}
      {scene === 'handoff' && (
        <>
          <g className="stayflow-step-present">
            <rect x="44" y="29" width="75" height="133" rx="15" fill={palette.blue} stroke={ink} strokeWidth="2.5" />
            <path d="M68 39h27m-23 112h20" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".4" />
            <rect x="52" y="56" width="59" height="75" rx="7" fill={paints.sky} />
            {qr(65, 74, 34)}
            <path d="M66 121h32" stroke={muted} strokeWidth="2" opacity=".3" strokeLinecap="round" />
          </g>
          <path
            className="stayflow-step-route"
            d="M130 96h43m-9-8 9 8-9 8"
            fill="none"
            stroke={ink}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="234" cy="40" r="15" fill={palette.skin} opacity="1" />
          <path d="M207 77q27-37 54 0" fill={palette.coral} opacity="1" />
          <rect x="189" y="73" width="90" height="64" rx="10" fill={palette.violetSoft} stroke={ink} strokeWidth="2" />
          <rect x="198" y="83" width="72" height="43" rx="5" fill={paints.mint} />
          <g className="stayflow-step-response">
            {check(234, 104)}
            <path d="M220 121h27" stroke={ink} strokeWidth="2" strokeLinecap="round" opacity=".3" />
          </g>
          <path d="M173 148h119" stroke={palette.coral} strokeWidth="4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
