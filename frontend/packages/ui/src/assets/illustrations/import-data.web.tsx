import type { ReactNode } from 'react';
import { applicationColorCss as color } from '../../application-colors';

export type ImportDataScene =
  /** A spreadsheet being filled in with a pencil. */
  | 'fill'
  /** A file coming from another system, carried over into StayFlow. */
  | 'transfer'
  /** The template spreadsheet with a download badge. */
  | 'template'
  /** A spreadsheet going up. */
  | 'upload'
  /** A spreadsheet being scanned line by line. */
  | 'reading'
  /** Rows dropping into the hotel's records. */
  | 'importing'
  /** Everything saved. */
  | 'done'
  /** Something to look at before going on. */
  | 'attention';

/**
 * Decorative scenes of the bulk import dialog: each step of the flow has one, drawn with the same flat teal-and-pale
 * style. The loops are slow and gentle; for people who ask for reduced motion every scene stands still and complete.
 * Copy and actions belong to the caller.
 */
export function ImportDataIllustration({ scene, size = 'large' }: { scene: ImportDataScene; size?: 'large' | 'card' }) {
  const palette = {
    ink: color('operationsAccentThemed'),
    tint: color('operationsInfoSurfaceThemed'),
    soft: color('desktopChartSurface'),
    paper: color('surfaceWhite'),
    success: color('operationsSuccessTextThemed'),
    successSoft: color('operationsSuccessSurfaceThemed'),
    amber: color('operationsWarningTextThemed'),
    amberSoft: color('desktopWarningIconSurface'),
  };
  return (
    <svg
      viewBox="0 0 240 160"
      aria-hidden="true"
      focusable="false"
      style={{
        display: 'block',
        width: '100%',
        maxWidth: size === 'card' ? 190 : 230,
        height: 'auto',
        aspectRatio: '240 / 160',
        flexShrink: 0,
      }}
    >
      <style>{`
        @keyframes di-import-pencil { 0%,100% { transform: translate(0px, 0px); } 30% { transform: translate(-30px, 6px); } 60% { transform: translate(-12px, 16px); } }
        @keyframes di-import-cell { 0%,15% { opacity: .25; } 40%,100% { opacity: 1; } }
        @keyframes di-import-bob { 0%,100% { transform: translateY(0px); } 50% { transform: translateY(5px); } }
        @keyframes di-import-rise { 0%,100% { transform: translateY(3px); } 50% { transform: translateY(-4px); } }
        @keyframes di-import-flow { to { stroke-dashoffset: -24; } }
        @keyframes di-import-scan { 0%,100% { transform: translateY(0px); } 50% { transform: translateY(54px); } }
        @keyframes di-import-drop { 0% { transform: translateY(-26px); opacity: 0; } 30% { opacity: 1; } 70%,100% { transform: translateY(0px); opacity: 1; } }
        @keyframes di-import-draw { from { stroke-dashoffset: 40; } to { stroke-dashoffset: 0; } }
        @keyframes di-import-twinkle { 0%,100% { opacity: .2; } 50% { opacity: 1; } }
        @keyframes di-import-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.08); } }
        .di-import-pencil { animation: di-import-pencil 4.4s ease-in-out infinite; }
        .di-import-cell { animation: di-import-cell 4.4s ease-in-out infinite; }
        .di-import-cell-2 { animation-delay: .7s; }
        .di-import-cell-3 { animation-delay: 1.4s; }
        .di-import-bob { animation: di-import-bob 2.4s ease-in-out infinite; }
        .di-import-rise { animation: di-import-rise 2.4s ease-in-out infinite; }
        .di-import-flow { stroke-dasharray: 6 6; animation: di-import-flow 1.6s linear infinite; }
        .di-import-scan { animation: di-import-scan 3.2s ease-in-out infinite; }
        .di-import-drop { animation: di-import-drop 2.8s ease-in infinite; }
        .di-import-drop-2 { animation-delay: .5s; }
        .di-import-drop-3 { animation-delay: 1s; }
        .di-import-draw { stroke-dasharray: 40; animation: di-import-draw .9s ease-out both; }
        .di-import-twinkle { animation: di-import-twinkle 2.2s ease-in-out infinite; }
        .di-import-twinkle-2 { animation-delay: .8s; }
        .di-import-pulse { transform-box: fill-box; transform-origin: center; animation: di-import-pulse 2.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .di-import-pencil, .di-import-cell, .di-import-bob, .di-import-rise, .di-import-flow, .di-import-scan,
          .di-import-drop, .di-import-draw, .di-import-twinkle, .di-import-pulse { animation: none; }
          .di-import-draw { stroke-dasharray: none; }
        }
      `}</style>
      <ellipse cx="120" cy="82" rx="104" ry="64" fill={palette.tint} />
      <ellipse cx="122" cy="146" rx="84" ry="4" fill={palette.ink} opacity=".1" />
      <g stroke={palette.ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {scene === 'fill' && <Fill {...palette} />}
        {scene === 'transfer' && <Transfer {...palette} />}
        {scene === 'template' && <Template {...palette} />}
        {scene === 'upload' && <Upload {...palette} />}
        {scene === 'reading' && <Reading {...palette} />}
        {scene === 'importing' && <Importing {...palette} />}
        {scene === 'done' && <Done {...palette} />}
        {scene === 'attention' && <Attention {...palette} />}
      </g>
    </svg>
  );
}

type Palette = {
  ink: string;
  tint: string;
  soft: string;
  paper: string;
  success: string;
  successSoft: string;
  amber: string;
  amberSoft: string;
};

/** The spreadsheet window the scenes share: a title bar with three dots and a grid of cells. */
function Sheet({
  ink,
  soft,
  paper,
  x = 62,
  y = 30,
  width = 116,
  height = 92,
  filled = 0,
  children,
}: Pick<Palette, 'ink' | 'soft' | 'paper'> & {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  /** Rows tinted as if they already hold data. */
  filled?: number;
  children?: ReactNode;
}) {
  const rows = Math.floor((height - 22) / 14);
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} rx="8" fill={paper} />
      <path d={`M${x} ${y + 8}a8 8 0 0 1 8-8h${width - 16}a8 8 0 0 1 8 8v8H${x}z`} fill={ink} />
      <g stroke="none" fill={paper}>
        <circle cx={x + 10} cy={y + 8} r="2" />
        <circle cx={x + 18} cy={y + 8} r="2" />
        <circle cx={x + 26} cy={y + 8} r="2" />
      </g>
      {Array.from({ length: rows }, (_, row) => (
        <g key={row}>
          <rect
            x={x + 8}
            y={y + 22 + row * 14}
            width={width - 16}
            height="10"
            rx="3"
            fill={row < filled ? soft : 'none'}
            stroke="none"
          />
          <path
            d={`M${x + 8} ${y + 22 + row * 14}h${width - 16}M${x + 42} ${y + 22 + row * 14}v10`}
            opacity=".28"
            strokeWidth="1.5"
          />
        </g>
      ))}
      {children}
    </g>
  );
}

function Fill({ ink, soft, paper, successSoft }: Palette) {
  return (
    <>
      <Sheet ink={ink} soft={soft} paper={paper} filled={2} />
      <rect className="di-import-cell" x="106" y="52" width="26" height="10" rx="3" fill={successSoft} stroke="none" />
      <rect
        className="di-import-cell di-import-cell-2"
        x="106"
        y="66"
        width="26"
        height="10"
        rx="3"
        fill={successSoft}
        stroke="none"
      />
      <rect
        className="di-import-cell di-import-cell-3"
        x="106"
        y="80"
        width="26"
        height="10"
        rx="3"
        fill={successSoft}
        stroke="none"
      />
      <g className="di-import-pencil">
        <g transform="rotate(-38 176 92)">
          <rect x="168" y="62" width="16" height="50" rx="3" fill="#F6B73C" />
          <path d="M168 62h16v8h-16z" fill={paper} />
          <path d="M168 112h16l-8 14z" fill={paper} />
          <path d="M173 120h6l-3 6z" fill={ink} stroke="none" />
        </g>
      </g>
    </>
  );
}

function Transfer({ ink, soft, tint, paper }: Palette) {
  return (
    <>
      <path d="M70 78a24 24 0 0 1 22-30 32 32 0 0 1 60-4 26 26 0 0 1 22 34z" fill={paper} stroke="none" opacity=".85" />
      <g className="di-import-bob">
        <rect x="102" y="30" width="38" height="48" rx="5" fill={paper} />
        <path d="M110 44h22M110 54h22M110 64h14" opacity=".55" />
      </g>
      <path className="di-import-flow" d="M98 84c-14 4-20 10-22 20" fill="none" />
      <path className="di-import-flow" d="M144 84c14 4 20 10 22 20" fill="none" />
      <path d="M62 108h32v26H62z" fill={ink} />
      <path d="M62 108l8-8h32l-8 8z" fill={soft} />
      <path d="M146 108h32v26h-32z" fill={soft} />
      <path d="M146 108l8-8h32l-8 8z" fill={tint} />
    </>
  );
}

function Template({ ink, soft, paper }: Palette) {
  return (
    <>
      <Sheet ink={ink} soft={soft} paper={paper} filled={4} />
      <g className="di-import-bob">
        <circle cx="168" cy="112" r="20" fill={ink} />
        <path d="M168 102v16m-8-7 8 8 8-8" stroke={paper} strokeWidth="3" fill="none" />
      </g>
    </>
  );
}

function Upload({ ink, soft, paper }: Palette) {
  return (
    <>
      <Sheet ink={ink} soft={soft} paper={paper} filled={3} />
      <g className="di-import-rise">
        <circle cx="168" cy="112" r="20" fill={ink} />
        <path d="M168 122v-16m-8 7 8-8 8 8" stroke={paper} strokeWidth="3" fill="none" />
      </g>
    </>
  );
}

function Reading({ ink, soft, paper, successSoft }: Palette) {
  return (
    <>
      <Sheet ink={ink} soft={soft} paper={paper} filled={0} />
      <g stroke="none" fill={soft}>
        <rect x="70" y="52" width="100" height="8" rx="3" />
        <rect x="70" y="66" width="100" height="8" rx="3" />
        <rect x="70" y="80" width="100" height="8" rx="3" />
        <rect x="70" y="94" width="100" height="8" rx="3" />
      </g>
      <g stroke="none" fill={successSoft}>
        <rect className="di-import-cell" x="70" y="52" width="40" height="8" rx="3" />
        <rect className="di-import-cell di-import-cell-2" x="70" y="66" width="56" height="8" rx="3" />
        <rect className="di-import-cell di-import-cell-3" x="70" y="80" width="48" height="8" rx="3" />
      </g>
      <g className="di-import-scan">
        <rect x="64" y="48" width="112" height="6" rx="3" fill={ink} stroke="none" opacity=".55" />
      </g>
    </>
  );
}

function Importing({ ink, soft, paper, tint }: Palette) {
  return (
    <>
      <g stroke="none">
        <rect
          className="di-import-drop"
          x="86"
          y="22"
          width="68"
          height="12"
          rx="4"
          fill={paper}
          stroke={ink}
          strokeWidth="2"
        />
        <rect className="di-import-drop di-import-drop-2" x="90" y="38" width="60" height="12" rx="4" fill={soft} />
        <rect className="di-import-drop di-import-drop-3" x="94" y="54" width="52" height="12" rx="4" fill={tint} />
      </g>
      <path d="M66 84h108l-10 52H76z" fill={paper} />
      <path d="M62 84h116" strokeWidth="4" />
      <path d="M92 100h56M96 114h48" opacity=".35" />
    </>
  );
}

function Done({ ink, successSoft, success, paper }: Palette) {
  return (
    <>
      <circle cx="120" cy="80" r="42" fill={successSoft} stroke="none" />
      <circle cx="120" cy="80" r="30" fill={success} stroke="none" />
      <path className="di-import-draw" d="m106 81 10 10 20-22" stroke={paper} strokeWidth="5" fill="none" />
      <g stroke="none" fill={ink}>
        <circle className="di-import-twinkle" cx="64" cy="48" r="3" />
        <circle className="di-import-twinkle di-import-twinkle-2" cx="182" cy="56" r="3" />
        <circle className="di-import-twinkle di-import-twinkle-2" cx="72" cy="118" r="2.5" />
        <circle className="di-import-twinkle" cx="176" cy="112" r="2.5" />
      </g>
    </>
  );
}

function Attention({ ink, soft, paper, amber, amberSoft }: Palette) {
  return (
    <>
      <Sheet ink={ink} soft={soft} paper={paper} filled={2} />
      <g className="di-import-pulse">
        <circle cx="168" cy="112" r="20" fill={amberSoft} stroke={amber} />
        <path d="M168 102v12" stroke={amber} strokeWidth="3" fill="none" />
        <circle cx="168" cy="121" r="2" fill={amber} stroke="none" />
      </g>
    </>
  );
}
