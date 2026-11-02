import { useEffect, useRef, useState } from 'react';
import {
  IconCheck,
  IconFirst,
  IconFullscreen,
  IconGrid,
  IconLast,
  IconMoon,
  IconNext,
  IconPdf,
  IconPrev,
  IconReset,
  IconSoundOff,
  IconSoundOn,
  IconView,
  IconZoomIn,
  IconZoomOut,
} from './Icons.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import { useLang, pick } from '../i18n/LangContext.jsx';
import { asset } from '../assets.js';

const SUB = {
  vi: 'Hồ sơ sản phẩm · Vận hành khách sạn',
  en: 'Product brochure · Hotel operations',
  ko: '제품 소개서 · 호텔 운영',
};

const L = {
  viewHead: { vi: 'Chế độ xem', en: 'View mode', ko: '보기 모드' },
  auto: { vi: 'Tự động (dễ đọc)', en: 'Auto (readable)', ko: '자동(가독성)' },
  single: { vi: 'Một trang', en: 'Single page', ko: '한 페이지' },
  spread: { vi: 'Hai trang', en: 'Two-page spread', ko: '두 페이지 펼침' },
  fitHead: { vi: 'Phóng to / thu nhỏ', en: 'Fit', ko: '맞춤' },
  fitPage: { vi: 'Vừa cả trang', en: 'Fit page', ko: '페이지 맞춤' },
  fitWidth: { vi: 'Vừa bề rộng', en: 'Fit width', ko: '너비 맞춤' },
  actual: { vi: 'Kích thước thật (100%)', en: 'Actual size (100%)', ko: '실제 크기(100%)' },
  viewBtn: { vi: 'Chế độ xem & fit', en: 'View & fit options', ko: '보기·맞춤 옵션' },
  soundOn: { vi: 'Tắt tiếng lật trang', en: 'Mute page-flip sound', ko: '페이지 소리 끄기' },
  soundOff: { vi: 'Bật tiếng lật trang', en: 'Unmute page-flip sound', ko: '페이지 소리 켜기' },
  pdf: { vi: 'Tải PDF', en: 'Download PDF', ko: 'PDF 다운로드' },
  pdfTitle: {
    vi: 'Tải xuống hồ sơ sản phẩm dạng PDF',
    en: 'Download the product brochure as PDF',
    ko: '제품 소개서를 PDF로 내려받기',
  },
  pdfWait: { vi: 'Đang chuẩn bị…', en: 'Preparing…', ko: '준비 중…' },
};

/**
 * Thanh dieu khien HOP NHAT — gom brand + dieu huong trang + zoom + che do xem
 * + ngon ngu + theme + toan man hinh vao mot thanh tren duy nhat.
 * Cac nhom phu (trang dau/cuoi, zoom, menu view, sound) an tren mobile qua
 * class .hide-mobile; prev/indicator/next luon hien de mobile van lat duoc.
 */
/** Ten file nguoi dung nhin thay trong thu muc Downloads. */
const PDF_NAME = {
  vi: 'StayFlow-ho-so-san-pham.pdf',
  en: 'StayFlow-product-brochure.pdf',
  ko: 'StayFlow-product-brochure-ko.pdf',
};

export default function Header({
  theme,
  onToggleTheme,
  label,
  atStart,
  atEnd,
  onFirst,
  onPrev,
  onNext,
  onLast,
  onToggleThumbs,
  thumbsOpen,
  zoom,
  viewMode,
  onViewMode,
  fit,
  sound,
  onPrint,
  printing,
}) {
  const { lang } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef(null);

  /* Tai thang file PDF dung san (public/pdf, sinh bang scripts/make-pdf.mjs).
     Neu file chua co tren server (chua chay lenh sinh PDF) thi quay ve duong
     in cua trinh duyet de nguoi dung van lay duoc ban PDF. */
  const downloadPdf = async () => {
    if (busy) return;
    setBusy(true);
    const url = asset(`pdf/StayFlow-ho-so-san-pham-${lang}.pdf`);
    try {
      const res = await fetch(url, { method: 'HEAD' });
      /* Phai kiem CA content-type: khi thieu file, server SPA tra ve
         index.html kem status 200 — chi xet res.ok se tai nham file HTML. */
      if (!res.ok || !(res.headers.get('content-type') || '').includes('pdf')) {
        throw new Error('chua co file PDF dung san');
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = PDF_NAME[lang] ?? PDF_NAME.vi;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      onPrint?.();
    } finally {
      setBusy(false);
    }
  };

  /* Dong menu khi bam ra ngoai / Escape */
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  };

  const pickFit = (fn) => () => {
    fn();
    setMenuOpen(false);
  };

  const viewItem = (mode, text) => (
    <button
      className={`menu__item${viewMode === mode ? ' is-active' : ''}`}
      type="button"
      role="menuitemradio"
      aria-checked={viewMode === mode}
      onClick={() => {
        onViewMode(mode);
        setMenuOpen(false);
      }}
    >
      {pick(text, lang)}
      {viewMode === mode && (
        <span className="menu__check">
          <IconCheck />
        </span>
      )}
    </button>
  );

  return (
    <header className="site-header">
      <div className="brand">
        <img className="brand__logo" src={asset('logos/diid-logo.png')} alt="StayFlow" />
        <span>StayFlow</span>
        <span className="brand__sub">{pick(SUB, lang)}</span>
      </div>

      <div className="header__spacer" />

      {/* -------- Dieu huong trang -------- */}
      <div className="toolbar__group">
        <button
          className="btn btn-secondary btn--icon"
          type="button"
          onClick={onToggleThumbs}
          aria-expanded={thumbsOpen}
          aria-label="Danh sách trang"
        >
          <IconGrid />
        </button>
        <button
          className="btn btn-secondary btn--icon hide-mobile hide-tablet"
          type="button"
          onClick={onFirst}
          disabled={atStart}
          aria-label="Trang đầu"
        >
          <IconFirst />
        </button>
        <button
          className="btn btn-secondary btn--icon"
          type="button"
          onClick={onPrev}
          disabled={atStart}
          aria-label="Trang trước"
        >
          <IconPrev />
        </button>
      </div>

      <span className="page-indicator" aria-live="polite">
        {label}
      </span>

      <div className="toolbar__group">
        <button
          className="btn btn-secondary btn--icon"
          type="button"
          onClick={onNext}
          disabled={atEnd}
          aria-label="Trang sau"
        >
          <IconNext />
        </button>
        <button
          className="btn btn-secondary btn--icon hide-mobile hide-tablet"
          type="button"
          onClick={onLast}
          disabled={atEnd}
          aria-label="Trang cuối"
        >
          <IconLast />
        </button>
      </div>

      <span className="toolbar__divider hide-mobile" aria-hidden="true" />

      {/* -------- Zoom + che do xem (desktop) -------- */}
      <div className="toolbar__group hide-mobile">
        <button
          className="btn btn-secondary btn--icon hide-tablet"
          type="button"
          onClick={zoom.zoomOut}
          disabled={zoom.scale <= zoom.min + 0.001}
          aria-label="Thu nhỏ"
        >
          <IconZoomOut />
        </button>
        <span className="zoom-level hide-tablet">{Math.round(zoom.scale * 100)}%</span>
        <button
          className="btn btn-secondary btn--icon hide-tablet"
          type="button"
          onClick={zoom.zoomIn}
          disabled={zoom.scale >= zoom.max - 0.001}
          aria-label="Phóng to"
        >
          <IconZoomIn />
        </button>
        <button
          className="btn btn-secondary btn--icon hide-tablet"
          type="button"
          onClick={zoom.reset}
          aria-label="Về 100%"
        >
          <IconReset />
        </button>

        <div className="menu-wrap" ref={menuRef}>
          <button
            className={`btn btn-secondary btn--icon${menuOpen ? ' is-open' : ''}`}
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={pick(L.viewBtn, lang)}
          >
            <IconView />
          </button>

          {menuOpen && (
            <div className="menu" role="menu">
              <p className="menu__label">{pick(L.viewHead, lang)}</p>
              {viewItem('auto', L.auto)}
              {viewItem('single', L.single)}
              {viewItem('spread', L.spread)}
              <div className="menu__divider" />
              <p className="menu__label">{pick(L.fitHead, lang)}</p>
              <button className="menu__item" type="button" role="menuitem" onClick={pickFit(fit.fitPage)}>
                {pick(L.fitPage, lang)}
              </button>
              <button className="menu__item" type="button" role="menuitem" onClick={pickFit(fit.fitWidth)}>
                {pick(L.fitWidth, lang)}
              </button>
              <button className="menu__item" type="button" role="menuitem" onClick={pickFit(fit.actualSize)}>
                {pick(L.actual, lang)}
              </button>
            </div>
          )}
        </div>
      </div>

      <span className="toolbar__divider" aria-hidden="true" />

      {/* -------- Ngon ngu + am thanh + theme + toan man hinh -------- */}
      <LanguageSwitcher />
      <button
        className="btn btn-secondary btn--icon hide-mobile"
        type="button"
        onClick={sound.toggle}
        aria-pressed={sound.enabled}
        aria-label={pick(sound.enabled ? L.soundOn : L.soundOff, lang)}
      >
        {sound.enabled ? <IconSoundOn /> : <IconSoundOff />}
      </button>
      {/* Tai PDF — mot cu bam ra file, khong qua hop thoai in */}
      <button
        className="btn btn-secondary btn--pdf hide-narrow"
        type="button"
        onClick={downloadPdf}
        disabled={busy || printing}
        title={pick(L.pdfTitle, lang)}
      >
        <IconPdf />
        <span className="btn__text">{pick(busy || printing ? L.pdfWait : L.pdf, lang)}</span>
      </button>
      <button
        className="btn btn-secondary btn--icon hide-narrow"
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      >
        <IconMoon />
      </button>
      <button
        className="btn btn-secondary btn--icon hide-mobile hide-tablet"
        type="button"
        onClick={toggleFullscreen}
        aria-label="Toàn màn hình"
      >
        <IconFullscreen />
      </button>
    </header>
  );
}
