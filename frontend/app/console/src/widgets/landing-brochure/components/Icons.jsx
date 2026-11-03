/** Bo icon dung chung — stroke theo currentColor de tu doi mau theo theme. */

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export const IconMoon = () => (
  <svg {...base}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
  </svg>
);

export const IconFullscreen = () => (
  <svg {...base}>
    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3" />
  </svg>
);

export const IconPrev = () => (
  <svg {...base} strokeWidth={2.2}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

export const IconNext = () => (
  <svg {...base} strokeWidth={2.2}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);

export const IconFirst = () => (
  <svg {...base}>
    <path d="M18 18 12 12l6-6M7 5v14" />
  </svg>
);

export const IconLast = () => (
  <svg {...base}>
    <path d="m6 18 6-6-6-6M17 5v14" />
  </svg>
);

export const IconGrid = () => (
  <svg {...base}>
    <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
  </svg>
);

export const IconClose = () => (
  <svg {...base}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

export const IconZoomOut = () => (
  <svg {...base}>
    <circle cx="11" cy="11" r="7" />
    <path d="M8 11h6M21 21l-4.3-4.3" />
  </svg>
);

export const IconZoomIn = () => (
  <svg {...base}>
    <circle cx="11" cy="11" r="7" />
    <path d="M11 8v6M8 11h6M21 21l-4.3-4.3" />
  </svg>
);

export const IconReset = () => (
  <svg {...base}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);

export const IconView = () => (
  <svg {...base}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M12 4v16" />
  </svg>
);

export const IconCheck = () => (
  <svg {...base}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

export const IconSoundOn = () => (
  <svg {...base}>
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" />
    <path d="M15.5 8.7a4.6 4.6 0 0 1 0 6.6" />
    <path d="M18.3 6a8.6 8.6 0 0 1 0 12" />
  </svg>
);

export const IconSoundOff = () => (
  <svg {...base}>
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" />
    <path d="m16 9.5 5 5m0-5-5 5" />
  </svg>
);

export const IconPdf = () => (
  <svg {...base}>
    <path d="M6 9V4h12v5M6 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-1M7 15h10v6H7z" />
  </svg>
);
