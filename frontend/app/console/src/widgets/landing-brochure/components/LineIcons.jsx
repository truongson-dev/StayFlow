/**
 * Bo icon net mong dung rieng cho noi dung brochure DiiD.
 *
 * Quy tac (theo yeu cau thiet ke):
 *  - chi dung net outline, do day dong nhat (stroke-width 1.6 lay tu .icon)
 *  - khung 24x24, khong to mau, mau lay theo currentColor
 *  - KHONG dung emoji, KHONG dung icon PNG tai su dung sai ngu canh
 *
 * Moi icon nhan prop `size` (px tren canvas 1600x1131), mac dinh 28.
 */

function Svg({ size = 28, children }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/* ---------- Nganh ---------- */

export const IconHospitality = (p) => (
  <Svg {...p}>
    <path d="M2 5v14" />
    <path d="M2 9h16a3 3 0 0 1 3 3v7" />
    <path d="M2 17h19" />
    <path d="M6.5 9v8" />
  </Svg>
);

export const IconManufacturing = (p) => (
  <Svg {...p}>
    <path d="M3 21V9l6 4V9l6 4V6h6v15z" />
    <path d="M2 21h20" />
    <path d="M18 10.5v3" />
  </Svg>
);

export const IconLogistics = (p) => (
  <Svg {...p}>
    <path d="M14 17V6a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1" />
    <path d="M9 17h2" />
    <path d="M18.5 17H21a1 1 0 0 0 1-1v-3.3a1 1 0 0 0-.22-.62l-2.9-3.7A1 1 0 0 0 18.1 8H14" />
    <circle cx="6.5" cy="17.5" r="2" />
    <circle cx="16.5" cy="17.5" r="2" />
  </Svg>
);

export const IconRobotics = (p) => (
  <Svg {...p}>
    <path d="M12 4.5V7" />
    <circle cx="12" cy="3" r="1.2" />
    <rect x="4" y="7" width="16" height="12" rx="2.5" />
    <path d="M2 12.5v2" />
    <path d="M22 12.5v2" />
    <path d="M9 12v1.6" />
    <path d="M15 12v1.6" />
  </Svg>
);

export const IconEducation = (p) => (
  <Svg {...p}>
    <path d="m12 4 9.5 4.4L12 12.8 2.5 8.4z" />
    <path d="M6.5 10.6V16c0 1.7 2.5 3.1 5.5 3.1s5.5-1.4 5.5-3.1v-5.4" />
    <path d="M20.5 9.2v5.3" />
  </Svg>
);

export const IconEnterprise = (p) => (
  <Svg {...p}>
    <path d="M3 21V6.2a1 1 0 0 1 .7-.95l7-2.2a1 1 0 0 1 1.3.95V21" />
    <path d="M12 10h8a1 1 0 0 1 1 1v10" />
    <path d="M2 21h20" />
    <path d="M6 8.5h2.5M6 12.5h2.5M6 16.5h2.5M15.5 14h2M15.5 17.5h2" />
  </Svg>
);

/* ---------- Nang luc ---------- */

export const IconIntelligence = (p) => (
  <Svg {...p}>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <rect x="9" y="9" width="6" height="6" rx="1.5" />
    <path d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2" />
  </Svg>
);

export const IconSoftware = (p) => (
  <Svg {...p}>
    <rect x="3" y="3" width="7" height="9" rx="1.5" />
    <rect x="14" y="3" width="7" height="5" rx="1.5" />
    <rect x="14" y="12" width="7" height="9" rx="1.5" />
    <rect x="3" y="16" width="7" height="5" rx="1.5" />
  </Svg>
);

export const IconAI = (p) => (
  <Svg {...p}>
    <path d="M13.2 3.4 11.6 8a2 2 0 0 1-1.3 1.3L5.7 10.8l4.6 1.5a2 2 0 0 1 1.3 1.3l1.6 4.6 1.5-4.6a2 2 0 0 1 1.3-1.3l4.6-1.5-4.6-1.5a2 2 0 0 1-1.3-1.3z" />
    <path d="M5 3v3M3.5 4.5h3" />
    <path d="M18 17.5v3M16.5 19h3" />
  </Svg>
);

export const IconTransformation = (p) => (
  <Svg {...p}>
    <path d="M21 8 13.5 15.5 9.5 11.5 3 18" />
    <path d="M15.5 8H21v5.5" />
    <path d="M3 4v3.5" />
  </Svg>
);

export const IconCloud = (p) => (
  <Svg {...p}>
    <path d="M17.2 19H8.5A5.5 5.5 0 1 1 13.8 12H15a3.5 3.5 0 0 1 2.2 7z" />
  </Svg>
);

export const IconAutomation = (p) => (
  <Svg {...p}>
    <rect x="3" y="4" width="7" height="6" rx="1.6" />
    <rect x="14" y="14" width="7" height="6" rx="1.6" />
    <path d="M6.5 10v4a3 3 0 0 0 3 3H14" />
  </Svg>
);

export const IconRealtime = (p) => (
  <Svg {...p}>
    <path d="M2 12h4l2.6-7 4.4 14 2.6-7H22" />
  </Svg>
);

export const IconMobile = (p) => (
  <Svg {...p}>
    <rect x="6.5" y="2" width="11" height="20" rx="2.6" />
    <path d="M11 18.5h2" />
  </Svg>
);

export const IconSecurity = (p) => (
  <Svg {...p}>
    <path d="M12 21.5s7.5-3.8 7.5-9.5V5.4L12 2.5 4.5 5.4v6.6c0 5.7 7.5 9.5 7.5 9.5z" />
    <path d="m9 12 2.2 2.2L15.2 10" />
  </Svg>
);

export const IconArchitecture = (p) => (
  <Svg {...p}>
    <path d="m12 2.8 9 4.6-9 4.6-9-4.6z" />
    <path d="m3 12.2 9 4.6 9-4.6" />
    <path d="m3 16.8 9 4.6 9-4.6" />
  </Svg>
);

/* ---------- Sau lop nang luc cua DiFlow ---------- */

/** 01 — Ket noi du lieu van hanh: nhieu nguon chum ve mot diem. */
export const IconConnect = (p) => (
  <Svg {...p}>
    <circle cx="4.5" cy="5" r="2" />
    <circle cx="4.5" cy="19" r="2" />
    <circle cx="19.5" cy="12" r="2.4" />
    <path d="M6.4 6.2 17.4 11M6.4 17.8 17.4 13" />
  </Svg>
);

/** 02 — Chuan hoa va gan ngu canh: cac khoi le duoc xep thang hang. */
export const IconStandardize = (p) => (
  <Svg {...p}>
    <path d="M3 5h11M3 12h18M3 19h7" />
    <rect x="16.5" y="3" width="4.5" height="4" rx="1.2" />
    <rect x="11.5" y="17" width="4.5" height="4" rx="1.2" />
  </Svg>
);

/** 03 — Mo hinh hoa quy trinh: so do BPMN thu nho. */
export const IconModel = (p) => (
  <Svg {...p}>
    <rect x="2.5" y="9" width="6" height="6" rx="1.6" />
    <rect x="15.5" y="3.5" width="6" height="5.5" rx="1.6" />
    <rect x="15.5" y="15" width="6" height="5.5" rx="1.6" />
    <path d="M8.5 12h3.2v-5.7h3.8M11.7 12v5.7h3.8M8.5 12h7" />
  </Svg>
);

/** 04 — Giam sat va phat hien sai lech: nhip do co mot diem canh bao. */
export const IconMonitor = (p) => (
  <Svg {...p}>
    <rect x="2.5" y="4" width="19" height="13" rx="2.2" />
    <path d="M6 12.5l3-3.5 2.5 2.5L15 7" />
    <path d="M8.5 20.5h7M12 17v3.5" />
  </Svg>
);

/** 05 — Phan tich va ho tro ra quyet dinh: kinh lup tren cot du lieu. */
export const IconAnalyze = (p) => (
  <Svg {...p}>
    <path d="M3 20V10M7.5 20v-6" />
    <circle cx="15" cy="11" r="5.5" />
    <path d="m19.2 15.2 2.8 2.8" />
    <path d="M12.8 12.2l1.7-2.1 1.6 1.3 1.6-2.3" />
  </Svg>
);

/** 06 — Cai tien lien tuc: vong lap di len. */
export const IconImprove = (p) => (
  <Svg {...p}>
    <path d="M20.5 12a8.5 8.5 0 1 1-2.9-6.4" />
    <path d="M20.8 3.5V9h-5.4" />
    <path d="m8.5 13 2.5 2.5L15.5 10" />
  </Svg>
);

/* ---------- Gia tri mang lai ---------- */

/** Minh bach van hanh. */
export const IconTransparency = (p) => (
  <Svg {...p}>
    <path d="M1.8 12S5.5 5.5 12 5.5 22.2 12 22.2 12 18.5 18.5 12 18.5 1.8 12 1.8 12z" />
    <circle cx="12" cy="12" r="3.2" />
  </Svg>
);

/** Phat hien diem nghen — pheu that co. */
export const IconBottleneck = (p) => (
  <Svg {...p}>
    <path d="M3 4h18l-7 8v9l-4-2.4V12z" />
    <path d="M8.5 8h7" />
  </Svg>
);

/** Phoi hop giua cac bo phan. */
export const IconCollaborate = (p) => (
  <Svg {...p}>
    <circle cx="8.5" cy="8" r="3" />
    <circle cx="17" cy="9.5" r="2.4" />
    <path d="M2.5 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
    <path d="M16 14.2c3 .3 5.5 2.3 5.5 5.3" />
  </Svg>
);

/** Ra quyet dinh dua tren du lieu — mot nut re nhanh. */
export const IconDecision = (p) => (
  <Svg {...p}>
    <path d="m12 2.5 4.2 4.2L12 10.9 7.8 6.7z" />
    <path d="M12 10.9v3.6M12 14.5H5.5v4M12 14.5H18.5v4" />
    <path d="M3 18.5h5M16 18.5h5" />
  </Svg>
);

/** Cai tien do luong duoc — dong ho do. */
export const IconMeasure = (p) => (
  <Svg {...p}>
    <path d="M3.5 18a9 9 0 1 1 17 0" />
    <path d="m12 18-3.4-5.6" />
    <circle cx="12" cy="18" r="1.4" />
    <path d="M3.5 18h3M17.5 18h3M12 5v2.2" />
  </Svg>
);

/* ---------- Gia tri cot loi ---------- */

/** Khoa hoc va dua tren bang chung. */
export const IconEvidence = (p) => (
  <Svg {...p}>
    <path d="M10 2.5v6.2L4.6 18a2.4 2.4 0 0 0 2.1 3.5h10.6a2.4 2.4 0 0 0 2.1-3.5L14 8.7V2.5" />
    <path d="M8.6 2.5h6.8" />
    <path d="M7.4 14.5h9.2" />
  </Svg>
);

/** Tich hop va thich ung. */
export const IconIntegrate = (p) => (
  <Svg {...p}>
    <path d="M9 3v4.5M15 3v4.5" />
    <rect x="5.5" y="7.5" width="13" height="6.5" rx="2" />
    <path d="M12 14v3.5a3.5 3.5 0 0 0 3.5 3.5H18" />
  </Svg>
);

/** Tin cay va trach nhiem. */
export const IconTrust = (p) => (
  <Svg {...p}>
    <path d="M2.5 10.5 6 7h4.5l2 1.8 2-1.8H19l2.5 3.5" />
    <path d="M12.5 8.8 9 12a1.7 1.7 0 0 0 2.4 2.4l.9-.9 3 3a1.6 1.6 0 0 0 2.3-2.3" />
    <path d="M2.5 10.5v5.2h3M21.5 10.5v5.2h-3" />
  </Svg>
);

/** Gia tri thuc tien. */
export const IconTarget = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.8" />
    <circle cx="12" cy="12" r="4.6" />
    <circle cx="12" cy="12" r="1" />
  </Svg>
);

/* ---------- Ho tro ---------- */

/** Nguon du lieu van hanh. */
export const IconDatabase = (p) => (
  <Svg {...p}>
    <ellipse cx="12" cy="5.5" rx="8" ry="3" />
    <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" />
    <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
  </Svg>
);

/** Chung nhan / quyet dinh cong nhan. */
export const IconAward = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="9" r="6" />
    <path d="m9 14.2-1.5 7 4.5-2.6 4.5 2.6-1.5-7" />
    <path d="m9.8 9 1.6 1.6L14.4 7.6" />
  </Svg>
);

/* ---------- Lien he / dieu huong ---------- */

export const IconQr = (p) => (
  <Svg {...p}>
    <rect x="3" y="3" width="7" height="7" rx="1.4" />
    <rect x="14" y="3" width="7" height="7" rx="1.4" />
    <rect x="3" y="14" width="7" height="7" rx="1.4" />
    <path d="M14 14h3v3h-3z" />
    <path d="M20.5 14v2M17 20.5h4M14 20.5h.5" />
  </Svg>
);

export const IconGlobe = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18" />
    <path d="M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9z" />
  </Svg>
);

export const IconMail = (p) => (
  <Svg {...p}>
    <rect x="2.5" y="5" width="19" height="14" rx="2.4" />
    <path d="m3 7.5 9 6 9-6" />
  </Svg>
);

export const IconPhone = (p) => (
  <Svg {...p}>
    <path d="M6.4 3h3l1.5 4-2 1.4a12.4 12.4 0 0 0 6.7 6.7l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2C10.7 18.9 5.1 13.3 4.4 5.2A2 2 0 0 1 6.4 3z" />
  </Svg>
);

export const IconPin = (p) => (
  <Svg {...p}>
    <path d="M12 21.5s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11z" />
    <circle cx="12" cy="10.4" r="2.6" />
  </Svg>
);

export const IconArrowUpRight = (p) => (
  <Svg {...p}>
    <path d="M7 17 17 7" />
    <path d="M8.5 7H17v8.5" />
  </Svg>
);

export const IconImage = (p) => (
  <Svg {...p}>
    <rect x="3" y="4.5" width="18" height="15" rx="2.4" />
    <circle cx="8.5" cy="10" r="1.6" />
    <path d="m4 17 4.8-4.5a1.8 1.8 0 0 1 2.5 0L16 17" />
    <path d="m14 15 1.7-1.6a1.8 1.8 0 0 1 2.5 0L20 15" />
  </Svg>
);
