/* global ResizeObserver, window */
import { useEffect, useState } from 'react';

/** Khung thiet ke goc moi trang: A4 ngang (ty le 1.414) => 1600x1131 */
export const PG_W = 1600;
export const PG_H = 1131;
const RATIO = PG_W / PG_H; // 1.4147

/** Duoi be rong nay luon doc 1 trang (mobile / tablet doc) */
const SINGLE_BELOW = 900;

/**
 * Nguong doc duoc: moi trang trong che do 2 trang phai rong toi thieu
 * chung nay (px CSS) thi chu than bai (~18-26px tren canvas 1650) moi
 * con doc ro ma khong can zoom. Duoi nguong -> tu roi ve 1 trang.
 */
export const MIN_SPREAD_PAGE_W = 640;

/**
 * Do kich thuoc san khau va tinh ra kich thuoc trang cho StPageFlip.
 *
 * `viewMode`:
 *  - 'auto'   : 2 trang CHI khi man du rong va moi trang >= nguong doc
 *               (xet ca chieu cao + ty le brochure, khong chi breakpoint rong);
 *  - 'single' : luon 1 trang;
 *  - 'spread' : nguoi dung ep 2 trang — van roi ve 1 trang khi man qua hep
 *               de khong vo layout.
 *
 * Tra ve null cho toi khi do duoc (tranh dung flipbook voi kich thuoc 0).
 */
export function useBookSize(stageRef, viewMode = 'auto') {
  const [size, setSize] = useState(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;

    const compute = () => {
      const sw = el.clientWidth;
      const sh = el.clientHeight;
      if (!sw || !sh) return;

      const availW = sw * 0.94;
      const availH = sh * 0.94;

      /* Neu xep 2 trang thi moi trang thuc te duoc bao nhieu px? */
      const spreadPageW = Math.min(availW, availH * RATIO * 2) / 2;

      let portrait;
      if (viewMode === 'single') portrait = true;
      else if (viewMode === 'spread') portrait = sw < 700;
      else portrait = sw < SINGLE_BELOW || spreadPageW < MIN_SPREAD_PAGE_W;

      const spreadRatio = portrait ? RATIO : RATIO * 2;
      const bw = Math.min(availW, availH * spreadRatio);
      const pageW = Math.floor(portrait ? bw : bw / 2);
      const pageH = Math.floor(bw / spreadRatio);

      setSize((prev) =>
        prev && prev.pageW === pageW && prev.pageH === pageH && prev.portrait === portrait
          ? prev
          : { portrait, pageW, pageH },
      );
    };

    compute();

    // Hai nguon tin hieu, co chu y:
    //  - ResizeObserver: bat thay doi kich thuoc cua chinh san khau
    //  - window resize:  bat thay doi khung nhin (mo DevTools, keo cua so,
    //    xoay man hinh). Chi RO thoi la khong du — da kiem chung.
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    window.addEventListener('resize', compute);
    window.addEventListener('orientationchange', compute);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', compute);
      window.removeEventListener('orientationchange', compute);
    };
  }, [stageRef, viewMode]);

  return size;
}
