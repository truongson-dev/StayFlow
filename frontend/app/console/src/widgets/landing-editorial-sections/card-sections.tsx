import { websitePath } from '@/shared/landing-platform';
import { useEffect, useState } from 'react';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './editorial-sections.module.css';
import { useI18n } from '@/shared/landing-i18n';
import { FeatureColumn, type ToneIcon } from '@/shared/landing-ui';
import { RequestGallery } from './request-gallery';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/** Icons for `ecosystem.points`: shifts, reminder timing, cleaning after checkout, photo or video proof. */
const ECOSYSTEM_ICONS: ToneIcon[] = [
  { name: 'users', tone: 'blue' },
  { name: 'clock', tone: 'amber' },
  { name: 'broom', tone: 'green' },
  { name: 'camera', tone: 'violet' },
];
/** Icons for `problems.points`: request types, stay-bound QR, live progress and chat, front-desk requests. */
const PROBLEM_ICONS: ToneIcon[] = [
  { name: 'bell', tone: 'amber' },
  { name: 'qr', tone: 'blue' },
  { name: 'clock', tone: 'violet' },
  { name: 'desk', tone: 'teal' },
];

/** Ảnh cho cụm ảnh xếp lớp. Nguồn Pexels (giấy phép Pexels — free to use,
    không bắt buộc ghi công): #8134188 Cottonbro Studio, #9462745 RDNE Stock
    Project, #10376254 RDNE Stock Project. Đã cắt vuông 1100×1100 để cùng một
    ảnh dùng được cho cả khung dọc 4:5 lẫn khung ngang 3:2. */
const OWNER_SLIDES = [
  websitePath('/team/manager-reviewing-report.webp'),
  websitePath('/team/housekeeping-room-turnover.webp'),
  websitePath('/team/daily-figures-desk.webp'),
];

function StackFrame({ className, active, alts }: { className: string; active: number; alts: string[] }) {
  return (
    <div className={marketingClasses(`photo-stack-frame ${className}`)}>
      {OWNER_SLIDES.map((src, i) => (
        <img
          key={src}
          src={src}
          // Chỉ ảnh đang hiện mới có alt; các ảnh còn lại là bản sao trang trí
          // nên phải ẩn khỏi trình đọc màn hình.
          alt={i === active ? alts[i] : ''}
          aria-hidden={i !== active}
          width={1100}
          height={1100}
          loading="lazy"
          decoding="async"
          className={marketingClasses(`photo-stack-slide ${i === active ? 'is-active' : ''}`)}
        />
      ))}
    </div>
  );
}

/** Right-side photo composition: portrait behind, smaller landscape at the bottom-left. */
function LayeredPhotoStack({ alts }: { alts: string[] }) {
  const [active, setActive] = useState(1);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setActive((n) => (n + 1) % OWNER_SLIDES.length), 5200);
    return () => window.clearInterval(id);
  }, []);

  const next = (active + 1) % OWNER_SLIDES.length;

  return (
    <figure className={marketingClasses('photo-stack')} data-scroll-motion="from-right">
      <StackFrame className={marketingClasses('photo-stack-main')} active={active} alts={alts} />
      <StackFrame className={marketingClasses('photo-stack-front')} active={next} alts={alts} />
    </figure>
  );
}

/** Section "Dành cho chủ và người quản lý" — trước đây là lưới 6 card portal
    cộng một dải 4 card giá trị, đọc như bảng liệt kê tính năng. Nay dùng đúng
    khuôn hai cột của section phía trên: cụm ảnh xếp lớp bên trái, giá trị dành
    cho chủ/quản lý bên phải. */
export function Ecosystem() {
  const { t } = useI18n();
  const e = t.ecosystem;

  return (
    <section id="he-sinh-thai" className={marketingClasses('section-y')}>
      <div className={marketingClasses('container-page')}>
        <div className={marketingClasses('assignment-layout grid gap-10 lg:grid-cols-[52fr_48fr] lg:gap-16 xl:gap-20')}>
          <FeatureColumn
            className={marketingClasses('assignment-copy')}
            overline={e.overline}
            title={e.title}
            desc={e.desc}
            points={e.points}
            icons={ECOSYSTEM_ICONS}
            pointTitles={e.pointTitles}
            solidIcons
            note={e.note}
          />
          <LayeredPhotoStack alts={e.slides} />
        </div>
      </div>
    </section>
  );
}

/** Section "Bài toán vận hành" — nằm giữa Hero và Ecosystem, chỉ có nhiệm vụ nêu
    vấn đề rồi dẫn sang giải pháp. Không badge hay CTA; bố cục editorial gồm
    overline có gạch ngang, lưới 2×2 các ý kèm icon nền nhạt, caption dưới ảnh. */
export function Problems() {
  const { t } = useI18n();
  const p = t.problems;

  return (
    <section id="tinh-nang" className={marketingClasses('section-y')}>
      <div className={marketingClasses('container-page')}>
        <div className={marketingClasses('request-layout grid gap-10 lg:grid-cols-[52fr_48fr] lg:gap-16 xl:gap-20')}>
          <RequestGallery />

          <FeatureColumn
            overline={p.overline}
            title={p.title}
            desc={p.desc}
            points={p.points}
            icons={PROBLEM_ICONS}
            pointTitles={p.pointTitles}
            solidIcons
            note={p.note}
          />
        </div>
      </div>
    </section>
  );
}
