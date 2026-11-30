import { useCallback, useEffect, useRef, useState } from 'react';

const MIN = 1;
const MAX = 4;
const STEP = 0.5;

/**
 * Tran "bake": khi zoom dung yen, phan zoom <= muc nay duoc nau vao kich
 * thuoc that cua sach (DOM render lai o dung resolution -> chu/anh sac net),
 * thay vi chi phong CSS transform lop raster cu. Tuong duong gioi han
 * devicePixelRatio khi render lai canvas ben PDF.js.
 */
const MAX_BAKE = 3;
const BAKE_DELAY = 320; // debounce: khong render lai lien tuc khi dang keo zoom

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

/**
 * Zoom & pan cho san khau.
 *
 * Transform duoc ghi thang vao DOM (khong qua state) de keo/pinch muot,
 * khong re-render moi frame. State chi giu muc zoom cho phan hien thi %.
 *
 * Do net 2 pha:
 *  1. Trong luc keo zoom: chi CSS transform (muot, chap nhan mo tam thoi).
 *  2. Zoom dung yen (debounce BAKE_DELAY): `bake` cap nhat -> App render lai
 *     sach o kich thuoc that x bake, transform con lai scale/bake ~ 1
 *     -> van ban va SVG duoc trinh duyet ve lai sac net.
 *
 * catcherRef la mot lop phu trong suot: chi bat su kien khi da zoom, de
 * thao tac keo khong bi StPageFlip hieu nham thanh lat trang.
 */
export function useZoom(stageRef, innerRef, catcherRef) {
  const [scale, setScale] = useState(1);
  const [bake, setBake] = useState(1);
  const st = useRef({ scale: 1, tx: 0, ty: 0 });
  const bakeRef = useRef(1);
  const bakeTimer = useRef(0);

  const apply = useCallback(
    (animate) => {
      const stage = stageRef.current;
      const inner = innerRef.current;
      const catcher = catcherRef.current;
      if (!stage || !inner || !catcher) return;

      const s = st.current;
      const r = inner.getBoundingClientRect();
      const limX = Math.max(0, (r.width - stage.clientWidth) / 2);
      const limY = Math.max(0, (r.height - stage.clientHeight) / 2);
      s.tx = clamp(s.tx, -limX, limX);
      s.ty = clamp(s.ty, -limY, limY);

      inner.classList.toggle('is-panning', !animate);
      inner.style.transform = `translate(${s.tx}px, ${s.ty}px) scale(${s.scale / bakeRef.current})`;

      const zoomed = s.scale > 1.001;
      stage.classList.toggle('is-zoomed', zoomed);
      catcher.style.pointerEvents = zoomed ? 'auto' : 'none';
      catcher.style.cursor = zoomed ? 'grab' : 'default';

      setScale(s.scale);
    },
    [stageRef, innerRef, catcherRef],
  );

  /** Sau khi zoom dung yen: nau muc zoom vao kich thuoc that cua sach */
  const scheduleBake = useCallback(() => {
    clearTimeout(bakeTimer.current);
    bakeTimer.current = setTimeout(() => {
      const target = clamp(st.current.scale, 1, MAX_BAKE);
      if (Math.abs(target - bakeRef.current) > 0.01) {
        bakeRef.current = target;
        setBake(target); // App se render lai sach + goi reapply() (layout effect)
      }
    }, BAKE_DELAY);
  }, []);

  /** Zoom quanh mot diem neo (toa do client) de khong bi nhay */
  const zoomAt = useCallback(
    (next, cx, cy, animate) => {
      const stage = stageRef.current;
      if (!stage) return;
      const s = st.current;
      const target = clamp(next, MIN, MAX);
      if (target === s.scale) return;

      const r = stage.getBoundingClientRect();
      const ox = (cx === undefined ? r.width / 2 : cx - r.left) - r.width / 2;
      const oy = (cy === undefined ? r.height / 2 : cy - r.top) - r.height / 2;

      const k = target / s.scale;
      s.tx = ox - (ox - s.tx) * k;
      s.ty = oy - (oy - s.ty) * k;
      s.scale = target;
      if (s.scale <= MIN + 0.001) {
        s.tx = 0;
        s.ty = 0;
      }
      apply(animate);
      scheduleBake();
    },
    [stageRef, apply, scheduleBake],
  );

  /** Zoom toi muc tuyet doi (dung cho cac che do fit) */
  const zoomTo = useCallback((target) => zoomAt(target, undefined, undefined, true), [zoomAt]);

  const reset = useCallback(() => {
    clearTimeout(bakeTimer.current);
    st.current = { scale: 1, tx: 0, ty: 0 };
    bakeRef.current = 1;
    setBake(1);
    apply(true);
  }, [apply]);

  const zoomIn = useCallback(() => zoomAt(st.current.scale + STEP, undefined, undefined, true), [zoomAt]);
  const zoomOut = useCallback(() => zoomAt(st.current.scale - STEP, undefined, undefined, true), [zoomAt]);

  const toggleZoom = useCallback(
    (cx, cy) => {
      if (st.current.scale > 1.001) reset();
      else zoomAt(2.5, cx, cy, true);
    },
    [reset, zoomAt],
  );

  /* ---------- Gan su kien ---------- */
  useEffect(() => {
    const stage = stageRef.current;
    const catcher = catcherRef.current;
    if (!stage || !catcher) return undefined;

    /* Ctrl + scroll (pinch tren trackpad) */
    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomAt(st.current.scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX, e.clientY, false);
    };

    /* Pinch 2 ngon */
    let pinch = null;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t) => ({
      x: (t[0].clientX + t[1].clientX) / 2,
      y: (t[0].clientY + t[1].clientY) / 2,
    });

    const onTouchStart = (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        pinch = { d: dist(e.touches), s: st.current.scale };
      }
    };
    const onTouchMove = (e) => {
      if (e.touches.length === 2 && pinch) {
        e.preventDefault();
        const m = mid(e.touches);
        zoomAt(pinch.s * (dist(e.touches) / pinch.d), m.x, m.y, false);
      }
    };

    /* Double tap */
    let lastTap = 0;
    const onTouchEnd = (e) => {
      if (e.touches.length < 2) pinch = null;
      if (e.touches.length > 0 || e.changedTouches.length !== 1) return;
      const now = Date.now();
      if (now - lastTap < 300) {
        e.preventDefault();
        const t = e.changedTouches[0];
        toggleZoom(t.clientX, t.clientY);
        lastTap = 0;
      } else {
        lastTap = now;
      }
    };

    const onDblClick = (e) => {
      e.preventDefault();
      toggleZoom(e.clientX, e.clientY);
    };

    /* Keo de di chuyen khi da zoom */
    let drag = null;
    const onPointerDown = (e) => {
      if (st.current.scale <= 1.001) return;
      drag = { x: e.clientX, y: e.clientY, tx: st.current.tx, ty: st.current.ty };
      catcher.setPointerCapture(e.pointerId);
      catcher.style.cursor = 'grabbing';
    };
    const onPointerMove = (e) => {
      if (!drag) return;
      st.current.tx = drag.tx + (e.clientX - drag.x);
      st.current.ty = drag.ty + (e.clientY - drag.y);
      apply(false);
    };
    const endDrag = (e) => {
      if (!drag) return;
      drag = null;
      catcher.style.cursor = 'grab';
      try {
        catcher.releasePointerCapture(e.pointerId);
      } catch {
        /* con tro da nha roi */
      }
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('touchstart', onTouchStart, { passive: false });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd, { passive: false });
    catcher.addEventListener('dblclick', onDblClick);
    catcher.addEventListener('pointerdown', onPointerDown);
    catcher.addEventListener('pointermove', onPointerMove);
    catcher.addEventListener('pointerup', endDrag);
    catcher.addEventListener('pointercancel', endDrag);

    apply(true);

    return () => {
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
      catcher.removeEventListener('dblclick', onDblClick);
      catcher.removeEventListener('pointerdown', onPointerDown);
      catcher.removeEventListener('pointermove', onPointerMove);
      catcher.removeEventListener('pointerup', endDrag);
      catcher.removeEventListener('pointercancel', endDrag);
    };
  }, [stageRef, catcherRef, apply, zoomAt, toggleZoom]);

  useEffect(() => () => clearTimeout(bakeTimer.current), []);

  return {
    scale,
    bake,
    zoomIn,
    zoomOut,
    zoomTo,
    reset,
    /* Goi lai sau khi DOM sach doi kich thuoc (bake/resize) de transform + gioi han pan khop */
    reapply: () => apply(true),
    min: MIN,
    max: MAX,
  };
}
