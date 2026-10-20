import { useId } from 'react';
import { useTheme, useThemeName } from 'tamagui';
import { checkinArtColors } from './checkin-colors';
export { CheckinStepIllustration } from './checkin-steps.web';
export { GroupPaymentIllustration, type GroupPaymentScene } from './group-payment.web';

/** Original StayFlow vector: an open hotel doorway, a suitcase and a welcoming sun. */
export function CheckinJourneyIllustration({ compact = false }: { compact?: boolean }) {
  const theme = useTheme();
  const id = `stayflow-welcome-${useId().replace(/:/g, '')}`;
  const dark = useThemeName().startsWith('dark');
  const primary = dark ? theme.color.val : theme.primary.val;
  const palette = checkinArtColors(dark);
  const muted = theme.muted.val;
  return (
    <svg
      viewBox="0 0 320 210"
      data-checkin-scene="welcome"
      aria-hidden="true"
      focusable="false"
      style={{ width: '100%', height: compact ? 104 : 184, display: 'block' }}
    >
      <defs>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={palette.skySoft} />
          <stop offset="1" stopColor={palette.sky} />
        </linearGradient>
        <linearGradient id={`${id}-wall`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={palette.coralSoft} />
          <stop offset="1" stopColor={palette.coral} />
        </linearGradient>
      </defs>
      {/* One welcoming action, then still: the sun rises, its rays spread, it winks. */}
      <style>{`@keyframes stayflow-journey-rise {0%{opacity:0;transform:translateY(30px)}45%{opacity:1}100%{opacity:1;transform:translateY(0)}} @keyframes stayflow-journey-rays {0%{opacity:0;transform:scale(.4)}70%{opacity:1;transform:scale(1.15)}100%{opacity:1;transform:scale(1)}} @keyframes stayflow-journey-wink {0%,100%{transform:scaleY(1)}50%{transform:scaleY(.1)}} .stayflow-journey-rise{animation:stayflow-journey-rise 1.2s .4s cubic-bezier(.33,1,.68,1) both} .stayflow-journey-rays{transform-origin:238px 49px;animation:stayflow-journey-rays .8s 1.4s ease-out both} .stayflow-journey-wink{transform-box:fill-box;transform-origin:center;animation:stayflow-journey-wink .4s 2.4s ease-in-out both} @media(prefers-reduced-motion:reduce){.stayflow-journey-rise,.stayflow-journey-rays,.stayflow-journey-wink{animation:none}}`}</style>
      <ellipse cx="160" cy="186" rx="117" ry="12" fill={primary} opacity=".08" />
      <path d="M80 180V85a66 66 0 0 1 132 0v95" fill={`url(#${id}-wall)`} />
      <path d="M101 180V87a45 45 0 0 1 90 0v93" fill={palette.surface} stroke={primary} strokeWidth="4" />
      <path d="M113 175V89a33 33 0 0 1 66 0v86" fill={`url(#${id}-glass)`} />
      <path d="M146 56v118m-31-67h63" stroke={primary} strokeWidth="3" opacity=".35" />
      <g className="stayflow-journey-rise">
        <circle cx="238" cy="49" r="23" fill={palette.gold} />
        <path d="M229 50q9 10 18 0" stroke={palette.detail} strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle className="stayflow-journey-wink" cx="230" cy="43" r="2" fill={palette.detail} />
        <circle cx="246" cy="43" r="2" fill={palette.detail} />
        <g className="stayflow-journey-rays">
          <path
            d="M235 14v-6m29 40h7m-14-25 5-5"
            stroke={palette.gold}
            strokeWidth="3"
            strokeLinecap="round"
            opacity=".5"
          />
        </g>
      </g>
      <rect x="190" y="125" width="57" height="54" rx="13" fill={palette.coral} stroke={primary} strokeWidth="1.5" />
      <path d="M207 125v-8q0-8 8-8h7q8 0 8 8v8" fill="none" stroke={primary} strokeWidth="4" />
      <path d="M205 137v28m27-28v28" stroke={palette.goldSoft} strokeWidth="3" opacity=".55" />
      <circle cx="202" cy="182" r="4" fill={muted} />
      <circle cx="236" cy="182" r="4" fill={muted} />
      <path
        d="M62 176v-38m0 18q-24-6-19-23 21 0 19 23m0-2q23-7 21-23-19 2-21 23"
        stroke={primary}
        strokeWidth="3"
        fill={palette.mint}
        fillOpacity=".9"
        strokeLinecap="round"
      />
      <path d="M51 170h22l-4 15H55z" fill={palette.violet} />
      <path d="m62 70 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill={palette.gold} opacity=".8" />
    </svg>
  );
}
