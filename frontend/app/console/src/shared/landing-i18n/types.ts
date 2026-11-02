export type Lang = 'vi' | 'en' | 'ko';
import type { LinkTarget } from '../landing-routing';

/** A labelled menu or footer link; see `LinkTarget` for where it can point. */
export type SiteLink = { label: string } & LinkTarget;

export interface Card {
  title: string;
  desc: string;
}

export interface Step {
  n: string;
  title: string;
  desc: string;
}

export type AudienceRole = 'owner' | 'operator' | 'reception' | 'housekeeping' | 'guest';

export interface Tab {
  key: AudienceRole;
  headline: string;
  pointTitles: string[];
  photoAlt: string;
  cta: string;
  label: string;
  /** Câu chủ đề của vai trò: nêu nhu cầu thực tế rồi mới tới các gạch đầu dòng. */
  summary: string;
  points: string[];
}

export interface PriceLimits {
  rooms: string;
  staff: string;
  branches: string;
}

export interface BillingDuration {
  /** Stable id used to match the same duration across languages, e.g. '1m' | '3m' | '6m' | '1y'. */
  key: string;
  label: string;
  /** Denominator shown after the price for this duration, e.g. '/tháng', '/3 tháng', '/năm'. */
  unit: string;
  months: number;
  /** Short tab badge for the longer commitments, e.g. "Tiết kiệm" / "Ưu đãi cao" / "Tốt nhất". */
  badge?: string;
}

export interface PriceTier {
  name: string;
  tagline: string;
  /** Stable catalog code; monetary values come from the public prices API. */
  code: 'STARTER' | 'PRO' | 'BUSINESS' | 'ENTERPRISE';
  /** Shown for contract pricing, e.g. "Liên hệ". */
  customPrice?: string;
  customSuffix?: string;
  limits: PriceLimits;
  /** Always-visible bullet points. */
  highlights: string[];
  /** Extra bullets revealed via the "view all features" toggle. */
  moreFeatures: string[];
  badge?: string;
  featured?: boolean;
  elevated?: boolean;
  enterprise?: boolean;
}

export interface Testimonial {
  quote: string;
  name: string;
  role: string;
}

export interface Faq {
  q: string;
  a: string;
}

export interface DownloadRole {
  key: 'manager' | 'staff' | 'reception';
  title: string;
  desc: string;
  points: string[];
  badge: string;
  /** Dong phu duoi danh sach tinh nang, noi ro ai la nguoi dung cua app nay. */
  helper: string;
}

export interface Content {
  nav: {
    /** Header mega menu, one product per guide topic in fixed icon order: guest, front desk, staff app, admin site. */
    solutions: {
      label: string;
      items: (SiteLink & { desc: string })[];
      featured: { title: string; desc: string; cta: string; href: string };
    };
    menu: SiteLink[];
    support: { label: string; items: SiteLink[] };
    brochure: string;
    demo: string;
    trial: string;
    signIn: string;
    signInOwnerLabel: string;
    signInOwnerDesc: string;
    signInSystemLabel: string;
    signInSystemDesc: string;
  };
  hero: {
    eyebrow: string;
    headline: string;
    /** Second headline line: `before` stays put while the words take turns; screen readers get the whole list. */
    headlineRotating: { before: string; words: string[] };
    sub: string;
    ctaPrimary: string;
    ctaSecondary: string;
    linkExplore: string;
    follow: string;
    badges: string[];
    /** Cards under the hero, in fixed icon order: take request, assign, done with proof, owner overview. */
    highlightsTitle: string;
    highlights: { title: string; desc: string }[];
    /** Title on the floating stat card overlaid on the hero photo panel. */
    statTitle: string;
    /** Two floating cards laid over the hero product panel. Data is illustrative
        demo content (same spirit as `mockup`), rendered as real DOM text so it
        stays translatable and sharp — never baked into an image. */
    showcasePanel: {
      /** Rows of the "today" card, in fixed icon order: check-in, pending records, rooms being cleaned. */
      statRows: { label: string; value: string }[];
      recentTitle: string;
      recentViewAll: string;
      recentRows: { name: string; room: string; time: string }[];
      /** Alt text cho ảnh trong panel hero, thứ tự cố định:
          0–3 ảnh nhân viên lễ tân (slideshow nền), 4–5 ảnh điện thoại
          (slideshow thiết bị), 6 ảnh màn hình dashboard. */
      slides: string[];
    };
  };
  ecosystem: {
    /** Overline editorial, cùng khuôn với `problems`. */
    overline: string;
    title: string;
    desc: string;
    /** Ba giá trị, render thành danh sách đánh số 01/02/03. */
    points: string[];
    pointTitles: string[];
    /** Câu kết, chỉ là text — không phải link. */
    note: string;
    /** Alt cho ba ảnh trong cụm ảnh xếp lớp, theo đúng thứ tự slide. */
    slides: string[];
  };
  problems: {
    /** Overline dạng editorial (in hoa, có gạch ngang phía trước) — không phải badge. */
    overline: string;
    title: string;
    desc: string;
    /** Ba vấn đề, render thành danh sách đánh số 01/02/03 có đường phân cách. */
    points: string[];
    pointTitles: string[];
    gallery: {
      label: string;
      previous: string;
      next: string;
      slides: { label: string; alt: string; caption: string }[];
    };
    /** Câu chuyển tiếp sang section giải pháp — chỉ là text, không phải link. */
    note: string;
    /** Caption đặt bên dưới ảnh, ngoài khung ảnh. */
    caption: string;
    /** Alt của ảnh minh hoạ — tả nội dung ảnh, khác với caption. */
    imageAlt: string;
  };
  solution: { title: string; desc: string; cards: Card[] };
  modules: {
    /** Overline dạng editorial (in hoa, có gạch ngang phía trước) — không phải badge. */
    overline: string;
    title: string;
    desc: string;
    /** Ba ý dành cho chủ khách sạn, render thành danh sách đánh số 01/02/03. */
    points: string[];
    /** Câu nhấn mạnh cuối cột chữ — chỉ là text, không phải link. */
    note: string;
    /** Alt cho ba lớp ảnh sản phẩm, theo thứ tự: dashboard, điện thoại, panel
        trạng thái phòng. */
    imageAlts: string[];
    cards: Card[];
  };
  process: { title: string; desc: string; steps: Step[] };
  audience: { title: string; desc: string; photoCredit: string; tabs: Tab[] };
  dashboard: {
    pointTitles: string[];
    galleryLabels: string[];
    imageLabels: string[][];
    previous: string;
    next: string;
    overline: string;
    title: string;
    desc: string;
    points: string[];
    note: string;
    imageAlt: string;
  };
  videoDemo: {
    overline: string;
    title: string;
    desc: string;
    points: string[];
    note: string;
    playLabel: string;
    listAria: string;
    /** Set when the videos are not spoken in the page language. */
    languageNote?: string;
    guideCta: string;
    channelCta: string;
  };
  benefits: { title: string; cards: Card[] };
  pricing: {
    loading: string;
    loadFailed: string;
    retry: string;
    unavailable: string;
    title: string;
    desc: string;
    durations: BillingDuration[];
    /** Template with a `{percent}` token shown under the duration tabs, e.g. "Đăng ký thời hạn dài hơn để tiết kiệm đến {percent}%." */
    maxSavingsHint: string;
    /** Template with a `{price}` token, e.g. "Tương đương {price}/tháng". */
    perMonthEquivalent: string;
    /** Prefix for the savings badge; component appends the computed percent, e.g. "Tiết kiệm" + "17%". */
    savingsLabel: string;
    viewDetails: string;
    hideDetails: string;
    /** Single CTA label shared by every tier, e.g. "Đăng ký ngay". */
    ctaLabel: string;
    tiers: PriceTier[];
    note: string;
    noteSecondary: string;
    noteScale: string;
  };
  social: {
    title: string;
    desc: string;
    partners: string[];
    testimonials: Testimonial[];
  };
  faq: { title: string; items: Faq[] };
  events: { eyebrow: string; title: string; desc: string };
  apps: {
    eyebrow: string;
    title: string;
    desc: string;
    heroStats: { value: string; label: string }[];
    roles: DownloadRole[];
    actions: {
      /** Nhan phu tren store badge, vd "Tai ve tren" / "Download on". */
      getOn: string;
      appStore: string;
      playStore: string;
      /** Nhan CTA rieng cua Chrome Extension (le tan). */
      chromeExtension: string;
      chromeExtensionDesc: string;
      /** Tên và mô tả của ứng dụng nhân viên trên App Store và Google Play. */
      staffApp: string;
      staffAppDesc: string;
      chromeStore: string;
      /** Chú thích dưới mã QR hiện khi rê chuột vào từng nút tải. */
      qrAppStore: string;
      qrPlayStore: string;
      qrChrome: string;
    };
    noteTitle: string;
    noteDesc: string;
    noteCta: string;
  };
  form: {
    panelTitle: string;
    panelDesc: string;
    pausePhotos: string;
    resumePhotos: string;
    viewPhoto: string;
    photoCredit: string;

    title: string;
    desc: string;
    /** Every field is required unless `optional`; the forms mark required labels with an asterisk. */
    fields: { name: string; label: string; type?: string; optional?: boolean }[];
    cta: string;
    /** Line under the submit button while sending or after a rejected submit. */
    submitting: string;
    /** Panel that replaces the form once the registration is stored; no internal request code is shown. */
    successTitle: string;
    success: string;
    again: string;
    error: string;
    validation: string;
    /** reCAPTCHA checkbox not ticked, expired or rejected. */
    captcha: string;
    /** Captcha could not load or be verified; names another contact channel. */
    unavailable: string;
    /** The email or phone already has a registration in progress; the existing code is never shown. */
    duplicate: string;
  };
  footer: {
    brand: string;
    columns: { title: string; items: SiteLink[] }[];
    /** Legal name of the operating company, as published in the terms of use. */
    company: string;
    contact: { label: string; value: string; href?: string }[];
    follow: string;
    getApp: string;
    copyright: string;
  };
  /** Tabbed tour of real screenshots, one tab per `nav.solutions` item; the tabs reuse its labels and descriptions. */
  productTour: {
    zoom: string;
    close: string;
    roles: { label: string; title: string; features: string[]; details: string[]; shots: string[] }[];
    title: string;
    desc: string;
    guideCta: string;
  };
  /** Illustrative before/after situations. Always shown with `note`: these are examples, not customer quotes. */
  scenarios: {
    title: string;
    desc: string;
    note: string;
    flowLabel: string;
    /** Illustrative coordination, not live task statuses. */
    items: {
      kind: 'homestay' | 'hotel' | 'apartment';
      title: string;
      situation: string;
      photoAlt: string;
      steps: [{ title: string }, { title: string }, { title: string }];
    }[];
  };
  ctaBand: {
    title: string;
    desc: string;
    primary: string;
    secondary: string;
  };
  common: {
    sectionEcosystem: string;
    langNames: Record<Lang, string>;
    /** Accessible labels for the theme toggle; describe the theme being switched TO. */
    themeToLight: string;
    themeToDark: string;
    /** Browser tab title and meta description; `index.html` holds the Vietnamese copy for the first paint. */
    siteTitle: string;
    siteDescription: string;
    brochureTitle: string;
    backToTop: string;
    zaloChat: string;
    /** Accessible name of the role tab list in the audience section. */
    audienceTabs: string;
  };
  /**
   * Copy rendered inside the product mockups (`ProductMockups.tsx`). These are
   * fake demo screens, not live data — but the labels still have to follow the
   * page language, so they belong here rather than hardcoded in the component.
   * Product/brand names (Operator Dashboard, Chrome Extension) stay untranslated.
   */
  mockup: {
    /** Demo property name shown in the dashboard header. */
    hotelName: string;
    /** 4 KPI tiles: `k` = label, `s` = sub-caption under the number. */
    metrics: { k: string; s: string }[];
    /** Caption next to the room map heading, e.g. "20 phòng". */
    roomCount: string;
    /** 5 labels in room-map legend order: available, occupied, cleaning, reserved, maintenance. */
    roomLegend: string[];
    receptionQueue: string;
    /** Prefix before a room number, e.g. "Phòng" → "Phòng 1204". */
    roomPrefix: string;
    /** 3 check-in statuses for the pending-guest rows. */
    pendingStatus: string[];
    newBadge: string;
    /** 3 service-request labels. */
    serviceLabels: string[];
    guestPortalSub: string;
    noApp: string;
    /** 3 steps in the guest check-in portal. */
    guestSteps: string[];
    /** 2 assistant capability rows. */
    assistantItems: string[];
    assistantCta: string;
  };
}
