/**
 * Cac manh dung chung cho 16 trang brochure san pham StayFlow.
 */
import { TOTAL } from '../pages/index.js';
import { IconImage } from './LineIcons.jsx';

/** Ten hien thi + ten phap nhan day du. Chi khai bao mot cho. */
export const BRAND = 'StayFlow';
export const LEGAL_NAME = {
  vi: 'Công ty TNHH Phát triển Trí tuệ số',
  en: 'Digital Intelligence Development Co., Ltd.',
  ko: '디지털 인텔리전스 개발 유한책임회사',
};

/**
 * Chan trang: ten muc ben trai, so trang / tong ben phai.
 * `brand` chi de ghi de cach viet wordmark tren mot trang cu the
 * (trang 02 dung "DIID" theo yeu cau); mac dinh van la BRAND.
 */
export function Folio({ section, n, total = TOTAL, brand = BRAND }) {
  return (
    <div className="pg__folio">
      <span>
        <b>{brand}</b> · {section}
      </span>
      <span>
        {String(n).padStart(2, '0')} / {String(total).padStart(2, '0')}
      </span>
    </div>
  );
}

/**
 * O cho anh that. Giu dung khung bo cuc de khi anh ve chi can thay <img>.
 * `label` = can anh gi, `hint` = goi y khung hinh / ty le.
 */
export function Slot({ label, hint, style }) {
  return (
    <div className="slot" style={style}>
      <IconImage size={30} />
      <span className="slot__label">{label}</span>
      {hint && <span className="slot__hint">{hint}</span>}
    </div>
  );
}

/**
 * Danh sach gach dau dong — brief yeu cau moi trang co 3-6 bullet de quet.
 * `items` la mang dictionary {vi,en,ko}; `pick` do trang goi truyen vao.
 */
export function Bullets({ items, render, columns = 1, style }) {
  return (
    <ul className="bul" style={columns > 1 ? { ...style, gridTemplateColumns: `repeat(${columns}, 1fr)` } : style}>
      {items.map((it, i) => (
        <li className="bul__i" key={i}>
          <span className="bul__d" aria-hidden="true" />
          <span>{render(it)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Dau hieu thuong hieu: o logo bo tron + chu DiiD.
 * `brand` chi de ghi de cach viet wordmark tren mot trang cu the,
 * giong prop cung ten o Folio; mac dinh van la BRAND.
 */
export function Brandmark({ src, size = 56, dark = false, showText = true, sub, brand = BRAND }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
      <img
        src={src}
        alt={brand}
        width={size}
        height={size}
        style={{ display: 'block', borderRadius: size * 0.24, boxShadow: '0 6px 18px -8px rgba(0,0,0,.45)' }}
      />
      {showText && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span
            style={{
              fontSize: size * 0.52,
              fontWeight: 700,
              letterSpacing: '-0.02em',
              lineHeight: 1,
              color: dark ? '#fff' : 'var(--d-ink)',
            }}
          >
            {brand}
          </span>
          {sub && (
            <span
              style={{
                fontSize: size * 0.26,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: dark ? 'rgba(255,255,255,.6)' : 'var(--d-muted)',
              }}
            >
              {sub}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
