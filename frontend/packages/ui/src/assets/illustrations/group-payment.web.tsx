import { Fragment, useId, type ReactNode } from 'react';
import { useTheme, useThemeName } from 'tamagui';
import { checkinArtColors } from './checkin-colors';

/** Who pays what in a group: the rooms before a choice, then one scene per way of paying. */
export type GroupPaymentScene = 'group' | 'shared-all' | 'separate' | 'shared-stay';

const billStarts = [41, 141, 241];
const billTilts = [-10, 4, 12];
/** Where the three room bills land on the shared bill. */
const sharedBillX = 177;
const sharedBillDrop = 49;

/** One keyframe track per room bill: each flies its own distance onto the shared bill. */
const collectKeyframes = billStarts
  .map((start, index) => {
    const distance = sharedBillX - start;
    const landed = `translate(${distance}px,${sharedBillDrop}px)`;
    return `@keyframes stayflow-pay-collect-${index} {0%,12%{opacity:1;transform:translate(0,0) rotate(0)}35%{opacity:1;transform:translate(${distance * 0.45}px,-23px) rotate(${billTilts[index]}deg)}53%{opacity:1;transform:${landed} scale(.8)}60%,100%{opacity:0;transform:${landed} scale(.7)}}
        .stayflow-pay-collect-${index}{opacity:0;animation-name:stayflow-pay-collect-${index}}`;
  })
  .join('\n');
const moneyKeyframes = (name: string, x: number, y: number) =>
  `@keyframes stayflow-pay-${name} {0%,58%{opacity:0;transform:translate(0,0)}64%{opacity:1;transform:translate(0,0)}78%{opacity:1;transform:translate(${x}px,${y}px)}85%,100%{opacity:0;transform:translate(${x}px,${y}px)}}
        .stayflow-pay-${name}{opacity:0;animation-name:stayflow-pay-${name}}`;

/**
 * Original, text-free group payment scenes in the check-in step language. Every motion shares one 4.5s timeline with a
 * quiet final hold; the base styles are the settled scene, so reduced motion keeps the paid bills and hides what travels.
 */
export function GroupPaymentIllustration({ scene }: { scene: GroupPaymentScene }) {
  const id = `stayflow-pay-${useId().replace(/:/g, '')}`;
  const theme = useTheme();
  const dark = useThemeName().startsWith('dark');
  const palette = checkinArtColors(dark);
  const line = dark ? theme.color.val : palette.detail;
  const ground = dark ? theme.color.val : theme.primary.val;
  const place = (x: number, y: number, content: ReactNode, scale = 1) => (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>{content}</g>
  );
  const use = (symbol: string, x = 0, y = 0, scale = 1) => place(x, y, <use href={`#${id}-${symbol}`} />, scale);
  const animated = (name: string, content: ReactNode) => (
    <g className={`stayflow-pay-motion stayflow-pay-${name}`}>{content}</g>
  );
  const room = (x: number, y: number, color: string, soft: string, scale = 1) =>
    place(
      x,
      y,
      <>
        <path d="M0 86V7q0-7 7-7h46q7 0 7 7v79" fill={palette.surface} stroke={line} strokeWidth="2" />
        <rect x="7" y="7" width="46" height="78" rx="3" fill={color} stroke={line} strokeWidth="1.5" />
        <rect x="14" y="14" width="32" height="24" rx="4" fill={soft} />
        {use('bed', 19, 17, 0.83)}
        <path d="M41 54h7M-5 87h70" stroke={line} strokeWidth="2.5" strokeLinecap="round" />
        <path d="M14 68v10h31" fill="none" stroke={line} opacity=".15" strokeWidth="1.5" />
      </>,
      scale,
    );
  const guest = (x: number, y: number, shirt: string, skin: string, scale = 1, paying = false) =>
    place(
      x,
      y,
      <>
        <path d="M-12 59l-2 25m23-25 4 25" fill="none" stroke={palette.hair} strokeWidth="9" strokeLinecap="round" />
        <path d="M-21 84h10m0 0h-4m24 0h10" stroke={line} strokeWidth="5" strokeLinecap="round" />
        <path d="M-24 61V44q0-22 24-22t24 22v17z" fill={shirt} stroke={line} strokeWidth="1.8" />
        <path d="M-6 16v9q6 8 12 0V16" fill={skin} stroke={line} strokeWidth="1.3" />
        <ellipse cy="0" rx="16" ry="19" fill={skin} stroke={line} strokeWidth="1.5" />
        <path d="M-16 0v-8q0-17 18-16 18 0 17 18l-5 10-3-17q-9 8-22 4l-3 11z" fill={palette.hair} />
        <path d="M-6 1h.5m10 0H5" stroke={palette.detail} strokeWidth="2.3" strokeLinecap="round" />
        <path
          d="m-2 5-1 3h3m-5 3q5 5 10 0"
          fill="none"
          stroke={palette.detail}
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <path d="M-16 40v14" stroke={line} opacity=".25" strokeWidth="1.4" strokeLinecap="round" />
        {paying ? (
          place(
            17,
            35,
            animated(
              'reach',
              <>
                <path d="m0 0 11 13 15-5" fill="none" stroke={skin} strokeWidth="9" strokeLinecap="round" />
                <path d="m-2-1 5 8" stroke={shirt} strokeWidth="12" strokeLinecap="round" />
              </>,
            ),
          )
        ) : (
          <path d="M16 40v13" stroke={line} opacity=".25" strokeWidth="1.4" strokeLinecap="round" />
        )}
      </>,
      scale,
    );
  const bill = (x: number, y: number, type: 'room' | 'all' | 'service', scale = 1, motion?: string) => {
    const drawing = (
      <>
        {use('receipt')}
        {type === 'service' ? (
          animated(
            'service-line',
            <>
              {use('cup', 6, 7, 0.45)}
              {use('bag', 20, 6, 0.34)}
            </>,
          )
        ) : (
          <>
            {use('bed', 5, 5, 0.82)}
            {type === 'all' && (
              <>
                {use('cup', 5, 29, 0.32)}
                {use('bag', 20, 28, 0.3)}
              </>
            )}
          </>
        )}
      </>
    );
    return place(x, y, motion ? animated(motion, drawing) : drawing, scale);
  };
  const paid = (x: number, y: number) => place(x, y, animated('paid', use('tick')));
  const payment = (x: number, y: number, motion: string, scale = 1) =>
    place(x, y, animated(motion, use('money')), scale);
  const sharedBill = (everything: boolean) =>
    animated(
      'shared-arrival',
      <>
        <path
          d="M160 81h59v78l-5-4-5 4-5-4-5 4-5-4-5 4-5-4-5 4-5-4-5 4-5-4-5 4z"
          fill={palette.surface}
          stroke={line}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect x="167" y="89" width="45" height="27" rx="4" fill={palette.skySoft} />
        {use('bed', 176, 91)}
        {everything ? (
          <>
            {use('cup', 171, 121, 0.65)}
            {use('bag', 193, 120, 0.56)}
          </>
        ) : (
          <path d="M171 126h37m-37 8h26" stroke={line} strokeWidth="2" opacity=".3" strokeLinecap="round" />
        )}
        <path d="M171 147h20" stroke={line} strokeWidth="2" opacity=".25" strokeLinecap="round" />
      </>,
    );
  const rooms = [
    { color: palette.coral, soft: palette.coralSoft, shirt: palette.violet, skin: palette.skinDeep },
    { color: palette.sky, soft: palette.skySoft, shirt: palette.blue, skin: palette.skin },
    { color: palette.gold, soft: palette.goldSoft, shirt: palette.mint, skin: palette.skinLight },
  ];
  return (
    <svg
      key={scene}
      viewBox="0 0 320 190"
      data-checkin-scene={`payment-${scene}`}
      data-checkin-layout="fit"
      aria-hidden="true"
      focusable="false"
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <defs>
        <g id={`${id}-bed`} fill="none" stroke={line} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M0 12V2m0 6h23q3 0 3 3v6H0m2 0v3m22-3v3" />
          <rect x="3" y="4" width="8" height="5" rx="2" fill={palette.white} />
          <path d="M12 5h10q4 0 4 4H12z" fill={palette.blue} />
        </g>
        <g id={`${id}-cup`} stroke={line} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 6h3q5 0 4 4t-7 4" fill="none" />
          <path d="M2 5h16l-2 14H5z" fill={palette.coral} />
          <path d="M0 21h20M7 1V-2m6 3v-3" fill="none" />
        </g>
        <g id={`${id}-bag`} stroke={line} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1 6h20l2 20H-1z" fill={palette.gold} />
          <path d="M6 9V3a5 5 0 0 1 10 0v6" fill="none" />
        </g>
        <g id={`${id}-receipt`} stroke={line} strokeWidth="1.6" strokeLinejoin="round">
          <path d="M0 0h32v43l-4-3-4 3-4-3-4 3-4-3-4 3-4-3-4 3z" fill={palette.surface} />
          <path d="M7 28h18m-18 6h12" fill="none" opacity=".35" strokeLinecap="round" />
        </g>
        <g id={`${id}-money`} stroke={line} strokeWidth="1.4">
          <rect width="25" height="14" rx="3" fill={palette.mint} />
          <circle cx="12.5" cy="7" r="3.5" fill={palette.mintSoft} />
          <path d="M4 5v4m17-4v4" strokeLinecap="round" />
        </g>
        <g id={`${id}-tick`}>
          <circle r="11" fill={palette.white} />
          <circle r="8.5" fill={palette.success} />
          <path
            d="m-4 0 3 3 6-6"
            fill="none"
            stroke={palette.white}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </defs>
      <style>{`
        ${collectKeyframes}
        ${moneyKeyframes('money-room', 18, -17)}
        ${moneyKeyframes('money-shared', 32, -8)}
        @keyframes stayflow-pay-shared-arrival {0%,12%{opacity:0;transform:scale(.88)}30%,100%{opacity:1;transform:scale(1)}}
        @keyframes stayflow-pay-paid {0%,80%{opacity:0;transform:scale(.4)}91%{opacity:1;transform:scale(1.12)}97%,100%{opacity:1;transform:scale(1)}}
        @keyframes stayflow-pay-reach {0%,57%{transform:rotate(15deg)}69%,82%{transform:rotate(-8deg)}94%,100%{transform:rotate(0)}}
        @keyframes stayflow-pay-service {0%,26%{opacity:1;transform:translate(0,0)}43%{opacity:1;transform:translate(9px,-9px)}61%{opacity:1;transform:translate(40px,0) scale(.7)}69%,100%{opacity:0;transform:translate(40px,0) scale(.7)}}
        @keyframes stayflow-pay-service-line {0%,58%{opacity:0}72%,100%{opacity:1}}
        @keyframes stayflow-pay-local-bill {0%,10%{opacity:0;transform:translateY(-8px)}27%,100%{opacity:1;transform:translateY(0)}}
        .stayflow-pay-motion{animation-duration:4.5s;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both;animation-iteration-count:1}
        .stayflow-pay-shared-arrival{animation-name:stayflow-pay-shared-arrival;transform-origin:188px 111px}
        .stayflow-pay-paid{animation-name:stayflow-pay-paid;transform-box:fill-box;transform-origin:center}
        .stayflow-pay-reach{animation-name:stayflow-pay-reach;transform-origin:0 0}
        .stayflow-pay-service{opacity:0;animation-name:stayflow-pay-service}
        .stayflow-pay-service-line{animation-name:stayflow-pay-service-line}
        .stayflow-pay-local-bill{animation-name:stayflow-pay-local-bill}
        @media(prefers-reduced-motion:reduce){.stayflow-pay-motion{animation:none!important}}
      `}</style>
      <ellipse cx="160" cy="174" rx="132" ry="8" fill={ground} opacity=".07" />
      <circle cx="166" cy="92" r="76" fill={palette.halo} opacity=".6" />
      {scene === 'group' && (
        <>
          {room(44, 32, palette.coral, palette.coralSoft, 0.95)}
          {room(130, 23, palette.sky, palette.skySoft, 1.05)}
          {room(228, 32, palette.gold, palette.goldSoft, 0.95)}
          {guest(79, 105, palette.violet, palette.skinDeep, 0.75)}
          {guest(160, 89, palette.blue, palette.skin, 0.91)}
          {guest(247, 105, palette.mint, palette.skinLight, 0.75)}
          {place(
            107,
            143,
            <>
              <path d="M3 0v-6q0-3 3-3h6q3 0 3 3v6" fill="none" stroke={line} strokeWidth="2" />
              <rect width="20" height="24" rx="4" fill={palette.coral} stroke={line} strokeWidth="1.5" />
              <path d="M6 5v13m8-13v13" stroke={line} opacity=".3" />
              <circle cx="4" cy="26" r="2" fill={line} />
              <circle cx="16" cy="26" r="2" fill={line} />
            </>,
          )}
        </>
      )}
      {scene === 'separate' &&
        rooms.map((item, index) => {
          const x = 22 + index * 98;
          return (
            <Fragment key={x}>
              {room(x + 5, 29, item.color, item.soft, 0.84)}
              {guest(x + 15, 112, item.shirt, item.skin, 0.64, true)}
              {bill(x + 47, 105, 'all', 1, 'local-bill')}
              {payment(x + 34, 140, 'money-room', 0.78)}
              {paid(x + 76, 149)}
            </Fragment>
          );
        })}
      {(scene === 'shared-all' || scene === 'shared-stay') && (
        <>
          {rooms.map((item, index) => {
            const x = 30 + index * 100;
            return (
              <Fragment key={x}>
                {room(x, 17, item.color, item.soft, 0.8)}
                {scene === 'shared-stay' && (
                  <>
                    {bill(x + 30, 64, 'service', 0.82)}
                    {place(x - 8, 74, animated('service', use(index === 1 ? 'bag' : 'cup', 0, 0, 0.61)))}
                  </>
                )}
              </Fragment>
            );
          })}
          {guest(113, 104, palette.blue, palette.skin, 0.78, true)}
          {sharedBill(scene === 'shared-all')}
          {billStarts.map((x, index) => (
            <Fragment key={x}>
              {place(
                x,
                sharedBillDrop,
                animated(`collect-${index}`, bill(0, 0, scene === 'shared-all' ? 'all' : 'room', 0.78)),
              )}
            </Fragment>
          ))}
          {payment(142, 137, 'money-shared')}
          {paid(216, 156)}
        </>
      )}
    </svg>
  );
}
