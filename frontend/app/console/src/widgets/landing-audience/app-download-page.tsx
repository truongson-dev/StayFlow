import { websitePath } from '@/shared/landing-platform';
import { LinkButton, SectionHeading } from '@di/ui/marketing.web';
import { Text } from '@di/ui';
import { STORE_QR_FILE, STORE_URL } from '@/shared/landing-content';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './audience.module.css';
import type { ReactNode } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import type { DownloadRole } from '@/shared/landing-i18n';
import { StoreBadge, type StoreKind } from './store-badges';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/** Anh nen hero: le tan that trong sanh khach san — anh chup that, khong phai
    illustration. Hai anh san pham (`/pms.png` dashboard, `/app.png` app di dong)
    deu la PNG nen trong suot DA CO san khung may, dat de len anh nen de noi ro
    "app di dong va cong cu web dung chung mot he". */
const ROLE_GLYPH: Record<DownloadRole['key'], () => ReactNode> = {
  manager: PersonGlyph,
  staff: PeopleGlyph,
  reception: ConciergeGlyph,
};

/** Ba the KHONG duoc nhin giong het nhau. Mau chi co mot (teal accent) nen
    phan biet bang CACH XU LY tile icon thay vi doi mau: mem → vien → dac.
    Bac tang dan cung khop voi so cong cu moi vai tro duoc dung. */
const ROLE_TILE: Record<DownloadRole['key'], string> = {
  manager: 'bg-brand-soft text-brand',
  staff: 'border border-brand/45 bg-brand-subtle text-brand',
  reception: 'bg-brand text-inverse shadow-btn',
};

/** Dải tải ứng dụng, hai cột: bên trái ba vai trò dùng StayFlow thế nào, bên
    phải giới thiệu các kênh tải (ứng dụng nhân viên trên App Store và Google
    Play, tiện ích lễ tân trên Chrome Web Store). Trước đây mỗi thẻ vai trò đều có
    một nút Google Play giống hệt nhau, đọc như ba ứng dụng khác nhau.

    Landing đặt dải này ngay sau section "Vai trò" để "vai trò → công cụ" đọc
    liền một mạch (id `ung-dung` để /ung-dung và menu "Ứng dụng" vẫn trỏ tới
    đây). Không có viền trên/dưới: landing kẹp dải giữa hai đường sóng. */
export function DownloadBand() {
  const { t } = useI18n();
  const a = t.apps.actions;

  return (
    <div id="ung-dung" className={marketingClasses('scroll-mt-20 bg-page-soft py-12 sm:py-16')}>
      <div className={marketingClasses('container-page download-layout')}>
        <div>
          <SectionHeading align="left" eyebrow={t.apps.eyebrow} title={t.apps.title} />
          <ul className={marketingClasses('download-roles mt-8')}>
            {t.apps.roles.map((role) => (
              <RoleRow key={role.key} role={role} />
            ))}
          </ul>
        </div>

        <aside className={marketingClasses('rounded-[2rem] border border-line bg-card p-5 shadow-soft sm:p-7')}>
          <StoreTile
            title={a.staffApp}
            desc={a.staffAppDesc}
            badges={[
              {
                kind: 'appStore',
                caption: a.getOn,
                name: a.appStore,
                href: STORE_URL.appStore,
                qrCaption: a.qrAppStore,
              },
              {
                kind: 'playStore',
                caption: a.getOn,
                name: a.playStore,
                href: STORE_URL.playStore,
                qrCaption: a.qrPlayStore,
              },
            ]}
          />
          <StoreTile
            title={a.chromeExtension}
            desc={a.chromeExtensionDesc}
            badges={[
              {
                kind: 'chrome',
                caption: a.getOn,
                name: a.chromeStore,
                href: STORE_URL.chrome,
                qrCaption: a.qrChrome,
              },
            ]}
          />

          <div className={marketingClasses('mt-6 flex items-start gap-3.5 rounded-3xl bg-page-soft p-5')}>
            <span
              className={marketingClasses(
                'grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand',
              )}
            >
              <HeadsetGlyph />
            </span>
            <div className={marketingClasses('min-w-0')}>
              <Text render="p" display="block" className={marketingClasses('text-sm font-bold text-ink')}>
                {t.apps.noteTitle}
              </Text>
              <Text render="p" display="block" className={marketingClasses('mt-1 text-sm leading-relaxed text-sub')}>
                {t.apps.noteDesc}
              </Text>
              <LinkButton
                noTextWrap
                href={websitePath('/#dang-ky')}
                className={marketingClasses('btn-secondary mt-4 px-4 py-2.5 text-sm')}
                intent="outline"
              >
                {t.apps.noteCta}
              </LinkButton>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Một vai trò: tile icon, mô tả, các việc chính và dòng cho biết vai trò đó
    dùng công cụ nào. */
function RoleRow({ role }: { role: DownloadRole }) {
  const Glyph = ROLE_GLYPH[role.key];

  return (
    <li className={marketingClasses('flex items-start gap-4 border-t border-line py-6')}>
      <span
        className={marketingClasses(`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${ROLE_TILE[role.key]}`)}
      >
        <Glyph />
      </span>
      <div className={marketingClasses('min-w-0')}>
        <Text
          render="h3"
          display="block"
          className={marketingClasses('text-lg font-extrabold leading-tight tracking-tight text-ink')}
        >
          {role.title}
        </Text>
        <Text render="p" display="block" className={marketingClasses('mt-1.5 text-sm leading-relaxed text-sub')}>
          {role.desc}
        </Text>
        <ul className={marketingClasses('download-role-points mt-3')}>
          {role.points.map((point) => (
            <li
              key={point}
              className={marketingClasses('flex items-start gap-2 text-[13px] leading-relaxed text-ink/85')}
            >
              <span
                className={marketingClasses(
                  'mt-[3px] grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand-soft text-brand',
                )}
              >
                <CheckGlyph />
              </span>
              <span>{point}</span>
            </li>
          ))}
        </ul>
        <Text render="p" display="block" className={marketingClasses('mt-3 text-[11.5px] leading-relaxed text-faint')}>
          {role.helper}
        </Text>
      </div>
    </li>
  );
}

type StoreLink = {
  kind: StoreKind;
  caption: string;
  name: string;
  /** Chỉ kho đã có link chính thức mới có href và mã QR. */
  href?: string;
  qrCaption?: string;
};

function StoreTile({ title, desc, badges }: { title: string; desc: string; badges: StoreLink[] }) {
  return (
    <div className={marketingClasses('store-tile')}>
      <div className={marketingClasses('store-tile-text')}>
        <Text render="h3" display="block" className={marketingClasses('text-base font-bold text-ink')}>
          {title}
        </Text>
        <Text render="p" display="block" className={marketingClasses('mt-1 text-[13px] leading-relaxed text-sub')}>
          {desc}
        </Text>
      </div>

      <div className={marketingClasses('store-downloads')}>
        {badges.map((badge) => (
          <StoreDownload key={badge.kind} {...badge} />
        ))}
      </div>
    </div>
  );
}

/** Rê chuột (hoặc focus bằng bàn phím) vào nút có link thì hiện mã QR phía
    trên để tải bằng điện thoại. Mã QR là ảnh sẵn trong `public/qr` (tạo bằng
    `tooling/landing/generate-store-qr.mjs`), không vẽ lúc chạy. Mã QR và nút xếp cùng một
    ô grid; mã được đẩy lên bằng transform nên không làm lệch bố cục. */
function StoreDownload({ kind, caption, name, href, qrCaption }: StoreLink) {
  const badge = <StoreBadge kind={kind} caption={caption} name={name} href={href} />;
  if (!href || !qrCaption) return badge;

  return (
    <div className={marketingClasses('store-download')}>
      {/* Neo cao 0: mã QR không chiếm chỗ trong bố cục, chỉ nổi lên phía trên nút. */}
      <div className={marketingClasses('store-qr')}>
        <div className={marketingClasses('store-qr-card')}>
          <div className={marketingClasses('store-qr-code')}>
            <img
              src={websitePath(`/qr/${STORE_QR_FILE[kind]}`)}
              alt={qrCaption}
              width={144}
              height={144}
              loading="lazy"
              decoding="async"
              className={marketingClasses('store-qr-image')}
            />
          </div>
          <Text
            render="p"
            display="block"
            className={marketingClasses('mt-2.5 text-center text-[11.5px] font-semibold leading-snug text-ink')}
          >
            {qrCaption}
          </Text>
        </div>
      </div>
      {badge}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Glyph noi bo: ve rieng cho trang nay vi bo Icon dung chung khong co dung
   nguoi / nguoi-nhom / chuong le tan / tai nghe.
   --------------------------------------------------------------------------- */

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function PersonGlyph() {
  return (
    <svg viewBox="0 0 24 24" className={marketingClasses('h-5.5 w-5.5')} aria-hidden="true" {...STROKE}>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20c0-3.6 3.1-6.2 7-6.2s7 2.6 7 6.2" />
    </svg>
  );
}

function PeopleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className={marketingClasses('h-5.5 w-5.5')} aria-hidden="true" {...STROKE}>
      <circle cx="9.5" cy="8.5" r="3.1" />
      <path d="M3.5 19.5c0-3.2 2.7-5.6 6-5.6s6 2.4 6 5.6" />
      <path d="M16.4 6.1a3.1 3.1 0 0 1 0 5.9M17.2 14.3c2 .8 3.3 2.7 3.3 5.2" />
    </svg>
  );
}

function ConciergeGlyph() {
  return (
    <svg viewBox="0 0 24 24" className={marketingClasses('h-5.5 w-5.5')} aria-hidden="true" {...STROKE}>
      <path d="M3 18.5h18" />
      <path d="M4.5 15.5a7.5 7.5 0 0 1 15 0Z" />
      <path d="M12 8v-.9" />
      <circle cx="12" cy="6" r="1.3" />
    </svg>
  );
}

function HeadsetGlyph() {
  return (
    <svg viewBox="0 0 24 24" className={marketingClasses('h-5.5 w-5.5')} aria-hidden="true" {...STROKE}>
      <path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2" />
      <path d="M4.5 13.2h1.6a1.4 1.4 0 0 1 1.4 1.4v2.4a1.4 1.4 0 0 1-1.4 1.4H4.5a.9.9 0 0 1-.9-.9v-3.4a.9.9 0 0 1 .9-.9ZM19.5 13.2h-1.6a1.4 1.4 0 0 0-1.4 1.4v2.4a1.4 1.4 0 0 0 1.4 1.4h1.6a.9.9 0 0 0 .9-.9v-3.4a.9.9 0 0 0-.9-.9Z" />
      <path d="M18 18.4v.6a2.4 2.4 0 0 1-2.4 2.4H13" />
    </svg>
  );
}

function CheckGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={marketingClasses('h-2.5 w-2.5')}
      aria-hidden="true"
      {...STROKE}
      strokeWidth={3.2}
    >
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}
