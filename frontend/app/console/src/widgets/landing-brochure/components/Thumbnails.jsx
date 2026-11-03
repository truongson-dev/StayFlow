import { useEffect, useRef, useState } from 'react';
import { PAGES } from '../pages/index.js';
import { PG_W } from '../hooks/useBookSize.js';
import { IconClose } from './Icons.jsx';

/**
 * Panel danh sach trang. Thumbnail render truc tiep tu chinh component trang
 * (thu nho bang transform) nen khong can bo anh thumbnail rieng.
 */
export default function Thumbnails({ open, current, onPick, onClose }) {
  const listRef = useRef(null);
  const [scale, setScale] = useState(0.1);

  useEffect(() => {
    if (!open) return undefined;
    const el = listRef.current;
    if (!el) return undefined;
    const fit = () => {
      const first = el.querySelector('.thumb');
      if (first && first.clientWidth) setScale(first.clientWidth / PG_W);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  return (
    <>
      <aside className={`thumbs${open ? ' is-open' : ''}`} aria-label="Danh sách trang">
        <div className="thumbs__head">
          <span>Mục lục trang</span>
          <button className="btn btn-secondary btn--icon" type="button" onClick={onClose} aria-label="Đóng">
            <IconClose />
          </button>
        </div>

        <div className="thumbs__list" ref={listRef}>
          {PAGES.map(({ n, title, Component }) => (
            <button
              key={n}
              type="button"
              className={`thumb${n - 1 === current ? ' is-current' : ''}`}
              title={title}
              aria-label={`Trang ${n}: ${title}`}
              onClick={() => onPick(n - 1)}
            >
              <span className="thumb__shot" aria-hidden="true">
                <span className="thumb__inner" style={{ transform: `scale(${scale})` }}>
                  <Component />
                </span>
              </span>
              <span className="thumb__no">{n}</span>
            </button>
          ))}
        </div>
      </aside>

      <div className={`scrim${open ? ' is-open' : ''}`} onClick={onClose} />
    </>
  );
}
