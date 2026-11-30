import { forwardRef } from 'react';
import HTMLFlipBook from 'react-pageflip';
import { PAGES, TOTAL } from '../pages/index.js';

/**
 * StPageFlip yeu cau moi trang con phai forward ref toi mot phan tu DOM that.
 * data-density="hard" cho bia truoc/sau de chung lat don le nhu bia cung.
 */
const Sheet = forwardRef(function Sheet({ children, density }, ref) {
  return (
    <div className="page" ref={ref} data-density={density}>
      {children}
    </div>
  );
});

/**
 * Luu y ve `key`:
 * StPageFlip.destroy() go bo chinh phan tu goc khoi DOM, nen khong the tai
 * dung instance khi doi kich thuoc. Dat key theo kich thuoc/huong de React
 * thao lap lai hoan toan — day chinh la cach xu ly sach bi mat khi resize
 * (vi du luc mo DevTools).
 */
export default function Flipbook({ size, startPage, onFlip, onFlipStart, bookRef }) {
  const { portrait, pageW, pageH } = size;

  return (
    <HTMLFlipBook
      key={`${portrait ? 'p' : 'l'}-${pageW}x${pageH}`}
      ref={bookRef}
      width={pageW}
      height={pageH}
      size="fixed"
      showCover
      usePortrait={portrait}
      startPage={startPage}
      flippingTime={780}
      maxShadowOpacity={0.5}
      drawShadow
      showPageCorners
      disableFlipByClick={false}
      mobileScrollSupport={false}
      swipeDistance={30}
      useMouseEvents
      className="flipbook"
      onFlip={(e) => onFlip(e.data)}
      onChangeState={(e) => {
        /* 'flipping' phat dung 1 lan khi bat dau animation lat -> tieng giay */
        if (e.data === 'flipping') onFlipStart?.();
      }}
    >
      {PAGES.map(({ n, Component }) => (
        <Sheet key={n} density={n === 1 || n === TOTAL ? 'hard' : 'soft'}>
          <Component />
        </Sheet>
      ))}
    </HTMLFlipBook>
  );
}
