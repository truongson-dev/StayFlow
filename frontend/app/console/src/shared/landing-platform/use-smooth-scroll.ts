import { useEffect } from 'react';

/** Phần quãng đường còn lại được đi trong mỗi khung 60 Hz. Nhỏ hơn thì trôi
    lâu và "lướt" hơn, lớn hơn thì bám tay hơn. */
const EASE_PER_FRAME = 0.085;
const FRAME_MS = 1000 / 60;
const LINE_PX = 40;

/** Cuộn quán tính cho chuột và trackpad: lăn chuột không nhảy trang theo từng
    nấc mà đẩy một đích cuộn, rồi mỗi khung hình trang trôi dần về đích đó và
    hãm lại êm. Các hiệu ứng theo vị trí cuộn (parallax, thanh tiến độ) vì thế
    cũng chuyển động liền mạch.

    Chỉ nhận sự kiện `wheel`, còn lại để trình duyệt tự xử lý: màn hình cảm ứng
    (vốn đã có quán tính), bàn phím, kéo thanh cuộn, link neo, ctrl + lăn để
    phóng to, lăn ngang. Khi con trỏ nằm trong một vùng tự cuộn được (textarea,
    danh sách) mà vùng đó còn chỗ để cuộn thì cũng nhường cho vùng đó. */
export function useSmoothScroll(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let target = window.scrollY;
    let current = window.scrollY;
    let frame = 0;
    let last = 0;

    const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight;

    const stop = () => {
      if (!frame) return;
      window.cancelAnimationFrame(frame);
      frame = 0;
    };

    const step = (now: number) => {
      const dt = last ? now - last : FRAME_MS;
      last = now;
      // Tính theo thời gian thật để màn 60 Hz và 120 Hz trôi cùng một tốc độ.
      const ease = 1 - Math.pow(1 - EASE_PER_FRAME, dt / FRAME_MS);
      current += (target - current) * ease;
      if (Math.abs(target - current) < 0.5) current = target;
      // `html { scroll-behavior: smooth }` sẽ làm mỗi lần gọi thành một animation
      // riêng, nên phải ép 'instant'.
      window.scrollTo({ top: current, behavior: 'instant' });
      frame = current === target ? 0 : window.requestAnimationFrame(step);
    };

    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || event.ctrlKey) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? window.innerHeight : 1);
      if (scrollsInside(event.target, delta) || pageScrollLocked()) return;

      event.preventDefault();
      if (!frame) {
        // Bắt đầu từ vị trí thật, phòng khi trang vừa được cuộn bằng cách khác.
        target = current = window.scrollY;
        last = 0;
        frame = window.requestAnimationFrame(step);
      }
      target = Math.min(Math.max(target + delta, 0), maxScroll());
    };

    // Người dùng chuyển sang bàn phím, thanh cuộn hoặc bấm link neo thì dừng
    // ngay, không giành lại quyền cuộn.
    const onKeyDown = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) stop();
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointerdown', stop);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      stop();
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [enabled]);
}

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

function pageScrollLocked() {
  const { documentElement: html, body } = document;
  return getComputedStyle(html).overflowY === 'hidden' || getComputedStyle(body).overflowY === 'hidden';
}

/** Có phần tử nào giữa con trỏ và trang còn tự cuộn được theo hướng `delta` không. */
function scrollsInside(start: EventTarget | null, delta: number) {
  let el = start instanceof Element ? start : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.scrollHeight > el.clientHeight) {
      const { overflowY } = getComputedStyle(el);
      if (overflowY === 'auto' || overflowY === 'scroll') {
        const room = delta > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
        if (room > 1) return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}
