import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import Flipbook from './components/Flipbook.jsx';
import Header from './components/Header.jsx';
import PrintSheet from './components/PrintSheet.jsx';
import Thumbnails from './components/Thumbnails.jsx';
import { IconNext, IconPrev } from './components/Icons.jsx';

import { PG_W, useBookSize } from './hooks/useBookSize.js';
import { useFlipSound } from './hooks/useFlipSound.js';
import { useTheme } from './hooks/useTheme.js';
import { useZoom } from './hooks/useZoom.js';
import { TOTAL } from './pages/index.js';

const VIEW_KEY = 'diid-brochure-view';

/** Doc so trang tu hash dang #p=5 (dem tu 1, giong FlipHTML5) */
function pageFromHash() {
  const m = /[#&]p=(\d+)/.exec(window.location.hash);
  if (!m) return 0;
  const n = parseInt(m[1], 10);
  return Number.isNaN(n) ? 0 : Math.max(0, Math.min(n - 1, TOTAL - 1));
}

export default function App() {
  const stageRef = useRef(null);
  const innerRef = useRef(null);
  const catcherRef = useRef(null);
  const bookRef = useRef(null);

  /* Che do hien thi: 'auto' (mac dinh, tu chon theo kha nang doc) / 'single' / 'spread' */
  const [viewMode, setViewMode] = useState(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      return v === 'single' || v === 'spread' ? v : 'auto';
    } catch {
      return 'auto';
    }
  });
  const changeViewMode = useCallback((m) => {
    setViewMode(m);
    try {
      localStorage.setItem(VIEW_KEY, m);
    } catch {
      /* private mode */
    }
  }, []);

  const size = useBookSize(stageRef, viewMode);
  const { theme, toggle: toggleTheme } = useTheme();
  const zoom = useZoom(stageRef, innerRef, catcherRef);
  const sound = useFlipSound();

  /* Kich thuoc THAT cua sach = kich thuoc fit x bake. Khi zoom dung yen,
     bake tang -> DOM render lai o dung resolution -> chu/anh sac net
     (khong phong CSS transform lop raster cu). */
  const bake = zoom.bake;
  const effSize = size
    ? {
        portrait: size.portrait,
        pageW: Math.round(size.pageW * bake),
        pageH: Math.round(size.pageH * bake),
      }
    : null;

  const [page, setPage] = useState(pageFromHash);
  const [thumbsOpen, setThumbsOpen] = useState(false);

  /* Trang bat dau cho moi lan flipbook duoc thao lap lai (khi doi kich thuoc).
     Doc qua ref de viec doi `page` khong lam remount flipbook. */
  const startPageRef = useRef(page);
  startPageRef.current = page;

  const getFlip = useCallback(() => bookRef.current?.pageFlip?.(), []);

  /* Canvas noi dung 1650x1200 -> ty le cho vua trang that (x bake).
     Layout effect + reapply de transform/pan khop NGAY khi DOM sach doi
     kich thuoc, tranh 1 frame sai kich thuoc khi bake. */
  useLayoutEffect(() => {
    if (!effSize) return;
    document.documentElement.style.setProperty('--pg-scale', effSize.pageW / PG_W);
    zoom.reapply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effSize?.pageW, effSize?.pageH, effSize?.portrait]);

  /* ---------- Cac che do fit (tinh tren kich thuoc fit goc, khong tinh bake) ---------- */
  const fitPage = zoom.reset; // vua ca trang trong san khau = zoom 100%
  const fitWidth = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !size) return;
    const bookW = size.portrait ? size.pageW : size.pageW * 2;
    zoom.zoomTo((stage.clientWidth * 0.98) / bookW);
  }, [size, zoom]);
  const actualSize = useCallback(() => {
    if (!size) return;
    zoom.zoomTo(PG_W / size.pageW); // 1px thiet ke = 1px CSS
  }, [size, zoom]);

  /* Dong bo hash */
  useEffect(() => {
    const h = `#p=${page + 1}`;
    if (window.location.hash !== h) window.history.replaceState(null, '', h);
  }, [page]);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  /* Dieu huong */
  const goTo = useCallback(
    (i) => {
      const t = Math.max(0, Math.min(i, TOTAL - 1));
      getFlip()?.turnToPage(t);
      setPage(t);
    },
    [getFlip],
  );
  const next = useCallback(() => getFlip()?.flipNext(), [getFlip]);
  const prev = useCallback(() => getFlip()?.flipPrev(), [getFlip]);

  /* Ban phim */
  useEffect(() => {
    const onKey = (e) => {
      if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      switch (e.key) {
        case 'ArrowRight':
        case 'PageDown':
          next();
          break;
        case 'ArrowLeft':
        case 'PageUp':
          prev();
          break;
        case 'Home':
          goTo(0);
          break;
        case 'End':
          goTo(TOTAL - 1);
          break;
        case 'Escape':
          setThumbsOpen(false);
          break;
        case 't':
        case 'T':
          setThumbsOpen((v) => !v);
          break;
        default:
          break;
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, prev, goTo]);

  /* --- Xuat PDF ---
     Mount <PrintSheet/> roi moi goi window.print(): ban in phai co trong DOM
     truoc khi trinh duyet chup layout. requestAnimationFrame x2 de React kip
     commit; doi tiep document.fonts.ready + anh xong, neu khong trang dau se
     in bang font du phong. */
  /* ?pdf=1: mount san ban in va KHONG goi window.print — che do danh cho
     scripts/make-pdf.mjs (headless Chrome tu chup ra file PDF). */
  const pdfMode = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('pdf');
  const [printing, setPrinting] = useState(pdfMode);

  useEffect(() => {
    if (!printing || pdfMode) return undefined;
    let done = false;
    const after = () => {
      if (done) return;
      done = true;
      setPrinting(false);
    };
    window.addEventListener('afterprint', after);

    const imagesReady = () => {
      const imgs = [...document.querySelectorAll('.print-sheet img')];
      return Promise.all(
        imgs.map((img) =>
          img.complete
            ? null
            : new Promise((res) => {
                img.addEventListener('load', res, { once: true });
                img.addEventListener('error', res, { once: true });
              }),
        ),
      );
    };

    requestAnimationFrame(() =>
      requestAnimationFrame(async () => {
        try {
          await Promise.all([document.fonts?.ready, imagesReady()]);
        } catch {
          /* font API khong co thi in luon */
        }
        window.print();
        /* Safari/iOS khong ban afterprint on dinh — go ban in sau mot nhip. */
        setTimeout(after, 1000);
      }),
    );

    return () => window.removeEventListener('afterprint', after);
  }, [printing, pdfMode]);

  const atStart = page <= 0;
  const atEnd = page >= TOTAL - 1;
  const portrait = size?.portrait ?? true;

  /* Che do landscape lat theo cap (spread) voi cac cap co dinh [2,3][4,5]...
     tuc chi so trai luon le. Deep-link #p=N co the roi vao trang phai (chi so
     chan) khien StPageFlip bao `page` chan; neu tinh label truc tiep tu do thi
     so dem lech 1 so voi spread that dang hien. Quy ve chi so trai cua spread
     de label luon khop cai dang xem. */
  const leftIdx = !portrait && !atStart && !atEnd && page % 2 === 0 ? page - 1 : page;

  const label =
    portrait || atStart || atEnd
      ? `${page + 1} / ${TOTAL}`
      : `${leftIdx + 1}–${Math.min(leftIdx + 2, TOTAL)} / ${TOTAL}`;

  /* Bia truoc nam nua phai, bia sau nua trai — dich nua trang de canh giua */
  let shift = 0;
  if (effSize && !portrait) {
    if (atStart) shift = -effSize.pageW / 2;
    else if (atEnd) shift = effSize.pageW / 2;
  }

  return (
    <>
      {/* Ban in nam NGOAI .app: khi in, toan bo .app bi an (xem
          styles/print-pdf.css) — de ben trong thi ban in bi an theo. */}
      {printing && <PrintSheet />}

      <div className="app">
        <Header
          theme={theme}
          onToggleTheme={toggleTheme}
          label={label}
          atStart={atStart}
          atEnd={atEnd}
          onFirst={() => goTo(0)}
          onPrev={prev}
          onNext={next}
          onLast={() => goTo(TOTAL - 1)}
          onToggleThumbs={() => setThumbsOpen((v) => !v)}
          thumbsOpen={thumbsOpen}
          zoom={zoom}
          viewMode={viewMode}
          onViewMode={changeViewMode}
          fit={{ fitPage, fitWidth, actualSize }}
          sound={sound}
          onPrint={() => setPrinting(true)}
          printing={printing}
        />

        <main className="stage" ref={stageRef}>
          <div className="stage__inner" ref={innerRef}>
            <div className="book-shift" style={{ transform: `translateX(${shift}px)` }}>
              {effSize && (
                <Flipbook
                  size={effSize}
                  startPage={startPageRef.current}
                  onFlip={setPage}
                  onFlipStart={sound.play}
                  bookRef={bookRef}
                />
              )}
            </div>
          </div>

          {/* Lop bat gesture pan — chi bat khi da zoom */}
          <div className="pan-catch" ref={catcherRef} />

          <button
            className="nav-arrow nav-arrow--prev"
            type="button"
            onClick={prev}
            disabled={atStart}
            aria-label="Trang trước"
          >
            <IconPrev />
          </button>
          <button
            className="nav-arrow nav-arrow--next"
            type="button"
            onClick={next}
            disabled={atEnd}
            aria-label="Trang sau"
          >
            <IconNext />
          </button>

          <p className="hint">Vuốt để lật trang · chụm 2 ngón để phóng to</p>

          <Thumbnails open={thumbsOpen} current={page} onPick={goTo} onClose={() => setThumbsOpen(false)} />

          {!size && (
            <div className="loader">
              <div className="loader__spin" />
            </div>
          )}
        </main>
      </div>
    </>
  );
}
