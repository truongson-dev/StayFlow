import { websitePath } from '@/shared/landing-platform';
import { Text } from '@di/ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './hero.module.css';
import { useEffect, useState } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import { Icon } from '@di/ui/marketing.web';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/** Cụm sản phẩm hero — các lớp nổi thẳng trên nền trang, KHÔNG có card/khung
    bao ngoài (bản cũ nhốt tất cả trong một panel teal bo góc 40px, nhìn gò bó
    và làm cụm nặng hơn hẳn phần chữ bên trái).

    Thứ tự lớp: vùng sáng nền → màn hình quản lý (neo, nằm trong luồng) →
    điện thoại ở lớp trước → hai thẻ dữ liệu hở ra hai mép đối nhau.

    Chỉ điện thoại chạy slideshow (2 màn hình sản phẩm, nhịp 3 giây); màn hình
    lớn đứng yên để bố cục có điểm neo. */

/** Ảnh sản phẩm là WebP nền trong suốt ĐÃ CÓ SẴN khung máy — cụm không dựng
    khung riêng, chỉ đặt ảnh cho đúng chỗ. Màn hình bên trong là ảnh chụp thật
    của StayFlow (cùng nguồn với `public/guide/`), ghép vào khung máy ở 1620px. */
const PHONE_SHOTS = [
  { src: websitePath('/product/guest-phone.webp'), alt: 4 },
  { src: websitePath('/product/staff-phone.webp'), alt: 5 },
];
const DASHBOARD_SHOT = { src: websitePath('/product/admin-monitor.webp'), alt: 6 };

const SLIDE_MS = 3000;

/** Icon cho từng dòng của thẻ "Vận hành hôm nay", cùng thứ tự với
    `hero.showcasePanel.statRows` trong i18n. */
const STAT_ICONS = ['scan', 'doc', 'broom'];

export default function HeroProductShowcase() {
  const { t } = useI18n();
  const panel = t.hero.showcasePanel;
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setTick((n) => n + 1), SLIDE_MS);
    return () => window.clearInterval(id);
  }, []);

  const phoneIndex = tick % PHONE_SHOTS.length;

  return (
    <div className={marketingClasses('hero-showcase')}>
      {/* Vùng sáng teal rất nhạt + blob mờ, tràn ra ngoài mép cụm nên không có
          biên nhìn thấy được. Thay cho panel bo góc + viền của bản cũ. */}
      <div className={marketingClasses('showcase-ambient')} aria-hidden />

      {/* Lớp 1 — màn hình quản lý, neo chính và là phần tử duy nhất nằm trong
          luồng, nên chiều cao cụm bám theo đúng chiều cao ảnh. */}
      <div className={marketingClasses('showcase-item showcase-monitor')}>
        <img src={DASHBOARD_SHOT.src} alt={panel.slides[DASHBOARD_SHOT.alt] ?? ''} decoding="async" />
      </div>

      {/* Lớp 2 — điện thoại ở phía trước. Cả hai ảnh nằm sẵn trong DOM và chỉ
          đổi opacity: swap `src` sẽ nháy trắng và tải lại ảnh mỗi vòng. */}
      <div className={marketingClasses('showcase-item showcase-phone')}>
        {PHONE_SHOTS.map((shot, i) => (
          <img
            key={shot.src}
            src={shot.src}
            alt={panel.slides[shot.alt] ?? ''}
            decoding="async"
            className={marketingClasses(`showcase-phone-shot${i === phoneIndex ? ' is-active' : ''}`)}
            aria-hidden={i !== phoneIndex}
          />
        ))}
      </div>

      {/* Lớp 3 — thẻ dữ liệu. */}
      <div className={marketingClasses('showcase-item showcase-card-stat')}>
        <div className={marketingClasses('showcase-float showcase-float-slow')}>
          <OperationCard title={t.hero.statTitle} rows={panel.statRows} />
        </div>
      </div>

      <div className={marketingClasses('showcase-item showcase-card-recent')}>
        <RecentCheckinCard title={panel.recentTitle} viewAll={panel.recentViewAll} rows={panel.recentRows} />
      </div>
    </div>
  );
}

function OperationCard({ title, rows }: { title: string; rows: { label: string; value: string }[] }) {
  return (
    <div className={marketingClasses('showcase-card')}>
      <div className={marketingClasses('flex items-center justify-between gap-3')}>
        <Text
          render="p"
          display="block"
          className={marketingClasses('text-[12px] font-semibold text-ink sm:text-[13px]')}
        >
          {title}
        </Text>
        <span className={marketingClasses('grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-brand-soft')}>
          <Icon name="chart" className={marketingClasses('h-3.5 w-3.5 text-brand')} />
        </span>
      </div>
      <div className={marketingClasses('mt-3 space-y-2 sm:space-y-2.5')}>
        {rows.map((row, i) => (
          <div key={row.label} className={marketingClasses('flex items-center gap-2.5')}>
            <Icon name={STAT_ICONS[i] ?? 'grid'} className={marketingClasses('h-4 w-4 shrink-0 text-brand')} />
            <span className={marketingClasses('min-w-0 flex-1 truncate text-[11px] text-sub sm:text-[12.5px]')}>
              {row.label}
            </span>
            <span className={marketingClasses('text-[14px] font-bold tabular-nums text-ink sm:text-[15px]')}>
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RecentCheckinCard({
  title,
  viewAll,
  rows,
}: {
  title: string;
  viewAll: string;
  rows: { name: string; room: string; time: string }[];
}) {
  return (
    <div className={marketingClasses('showcase-card')}>
      <Text render="p" display="block" className={marketingClasses('text-[12px] font-semibold text-ink')}>
        {title}
      </Text>
      <ul className={marketingClasses('mt-2.5 space-y-2')}>
        {rows.map((row) => (
          <li key={row.name} className={marketingClasses('flex items-center gap-1.5 text-[11px]')}>
            <span
              className={marketingClasses(
                'grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-soft text-[9px] font-bold text-brand',
              )}
            >
              {initials(row.name)}
            </span>
            <span className={marketingClasses('min-w-0 flex-1 truncate text-sub')}>{row.name}</span>
            <span className={marketingClasses('shrink-0 font-semibold tabular-nums text-ink')}>{row.room}</span>
            <span className={marketingClasses('shrink-0 tabular-nums text-faint')}>{row.time}</span>
          </li>
        ))}
      </ul>
      <Text
        render="p"
        display="block"
        className={marketingClasses(
          'mt-3 rounded-lg bg-brand-subtle py-1.5 text-center text-[11px] font-semibold text-brand',
        )}
      >
        {viewAll}
      </Text>
    </div>
  );
}

/** Hai chữ cái đầu của tên, đọc từ cuối lên vì tên người Việt đặt tên riêng
    sau cùng ("Nguyễn Văn A" → "VA"). */
function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(-2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}
