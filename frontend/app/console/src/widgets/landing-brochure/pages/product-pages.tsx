import type { ReactNode } from 'react';

// @ts-expect-error The asset helper is authored in JSX-compatible JavaScript and verified by the Console build.
import { asset } from '../assets.js';
// @ts-expect-error Shared brochure parts are authored in JSX and verified by the Console build.
import { Folio, LEGAL_NAME } from '../components/PageParts.jsx';
// @ts-expect-error The brochure language provider is authored in JSX and verified by the Console build.
import { pick, useLang } from '../i18n/LangContext.jsx';

type Lang = 'vi' | 'en' | 'ko';
type Copy = Record<Lang, string>;

const c = (vi: string, en: string, ko: string): Copy => ({ vi, en, ko });

function useCopy() {
  const { lang } = useLang() as { lang: Lang };
  return { lang, t: (value: Copy) => pick(value, lang) as string };
}

function Page({
  children,
  section,
  n,
  tone = 'light',
}: {
  children: ReactNode;
  section: Copy;
  n: number;
  tone?: 'light' | 'soft' | 'dark';
}) {
  const { t } = useCopy();
  return (
    <div className="pg-canvas">
      <div className={`pg product-page${tone === 'soft' ? ' pg--soft' : ''}${tone === 'dark' ? ' pg--dark' : ''}`}>
        {children}
        <Folio section={t(section)} n={n} />
      </div>
    </div>
  );
}

function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <div className="product-brand">
      <img src={asset('logos/diid-logo.png')} alt="StayFlow" />
      <div>
        <strong style={inverse ? { color: '#fff' } : undefined}>StayFlow</strong>
        <span style={inverse ? { color: 'rgba(255,255,255,.72)' } : undefined}>by DiiD</span>
      </div>
    </div>
  );
}

function Heading({ title, intro, inverse = false }: { title: Copy; intro?: Copy; inverse?: boolean }) {
  const { t } = useCopy();
  return (
    <header className="product-heading">
      <h2 style={inverse ? { color: '#fff' } : undefined}>{t(title)}</h2>
      {intro ? <p style={inverse ? { color: 'rgba(255,255,255,.84)' } : undefined}>{t(intro)}</p> : null}
    </header>
  );
}

function Shot({ src, alt, className = '' }: { src: string; alt: Copy; className?: string }) {
  const { t } = useCopy();
  return <img className={`product-shot ${className}`} src={asset(`images/${src}`)} alt={t(alt)} />;
}

function CopyList({ items, inverse = false }: { items: Copy[]; inverse?: boolean }) {
  const { t } = useCopy();
  return (
    <ul className={`product-list${inverse ? ' product-list--inverse' : ''}`}>
      {items.map((item) => (
        <li key={item.en}>{t(item)}</li>
      ))}
    </ul>
  );
}

function Pillars({ items }: { items: { title: Copy; body: Copy }[] }) {
  const { t } = useCopy();
  return (
    <div className="product-pillars">
      {items.map((item) => (
        <article key={item.title.en}>
          <h3>{t(item.title)}</h3>
          <p>{t(item.body)}</p>
        </article>
      ))}
    </div>
  );
}

const sections = {
  cover: c('Hồ sơ sản phẩm', 'Product brochure', '제품 소개서'),
  contents: c('Nội dung', 'Contents', '목차'),
  overview: c('Tổng quan', 'Overview', '개요'),
  surfaces: c('Bốn điểm chạm', 'Four touchpoints', '네 가지 접점'),
  guest: c('Khách lưu trú', 'Guest journey', '투숙객 여정'),
  frontDesk: c('Lễ tân', 'Front desk', '프런트'),
  stay: c('Nhận và trả phòng', 'Check-in and checkout', '체크인과 체크아웃'),
  staff: c('Nhân viên', 'Staff app', '직원 앱'),
  tasks: c('Điều phối công việc', 'Task coordination', '업무 조정'),
  communication: c('Liên lạc', 'Communication', '커뮤니케이션'),
  owner: c('Chủ khách sạn', 'Hotel owner', '호텔 소유주'),
  pms: c('PMS StayFlow', 'StayFlow PMS', 'StayFlow PMS'),
  operations: c('Tài chính và vận hành', 'Finance and operations', '재무와 운영'),
  intelligence: c('DiFlow', 'DiFlow', 'DiFlow'),
  platform: c('Nền tảng', 'Platform', '플랫폼'),
  contact: c('Liên hệ', 'Contact', '문의'),
};

export function ProductCover() {
  const { t } = useCopy();
  return (
    <Page section={sections.cover} n={1} tone="dark">
      <div className="product-cover">
        <div className="product-cover__copy">
          <Brand inverse />
          <div>
            <h1>{t(c('Một luồng vận hành rõ ràng', 'One clear operating flow', '하나의 명확한 운영 흐름'))}</h1>
            <p>
              {t(
                c(
                  'StayFlow kết nối khách lưu trú, lễ tân, nhân viên và chủ khách sạn từ lúc nhận phòng đến khi hoàn tất dịch vụ.',
                  'StayFlow connects guests, front desk, staff and hotel owners from check-in through service completion.',
                  'StayFlow은 체크인부터 서비스 완료까지 투숙객, 프런트, 직원, 호텔 소유주를 연결합니다.',
                ),
              )}
            </p>
          </div>
          <div className="product-cover__meta">
            <strong>
              {t(
                c(
                  'Khách sạn · Homestay · Căn hộ dịch vụ',
                  'Hotels · Homestays · Serviced apartments',
                  '호텔 · 홈스테이 · 서비스드 아파트',
                ),
              )}
            </strong>
            <span>
              {t(
                c(
                  'Web cho khách · Tiện ích lễ tân · Ứng dụng nhân viên · Console quản lý',
                  'Guest web · Front-desk extension · Staff app · Management console',
                  '고객 웹 · 프런트 확장 프로그램 · 직원 앱 · 관리 콘솔',
                ),
              )}
            </span>
          </div>
        </div>
        <div className="product-cover__media">
          <Shot
            src="extension-rooms.png"
            alt={c(
              'Tiện ích lễ tân hiển thị sơ đồ phòng',
              'Front-desk extension showing the room board',
              '객실 현황을 보여 주는 프런트 확장 프로그램',
            )}
          />
          <div className="product-cover__phones">
            <Shot
              src="mobile-home.png"
              alt={c(
                'Ứng dụng nhân viên hiển thị ca trực và công việc',
                'Staff app showing the active shift and tasks',
                '근무조와 업무를 보여 주는 직원 앱',
              )}
            />
            <Shot
              src="guest-review.png"
              alt={c(
                'Trang web khách rà soát thông tin trước khi tạo QR',
                'Guest web reviewing stay details before creating the QR',
                'QR 생성 전 투숙 정보를 확인하는 고객 웹',
              )}
            />
          </div>
        </div>
      </div>
    </Page>
  );
}

const CONTENTS = [
  [3, c('StayFlow là gì', 'What StayFlow is', 'StayFlow 소개')],
  [4, c('Bốn điểm chạm', 'Four touchpoints', '네 가지 접점')],
  [5, c('Hành trình khách lưu trú', 'Guest journey', '투숙객 여정')],
  [6, c('Tiện ích lễ tân', 'Front-desk extension', '프런트 확장 프로그램')],
  [7, c('Nhận và trả phòng', 'Check-in and checkout', '체크인과 체크아웃')],
  [8, c('Ứng dụng nhân viên', 'Staff app', '직원 앱')],
  [9, c('Điều phối công việc', 'Task coordination', '업무 조정')],
  [10, c('Kênh liên lạc và thông báo', 'Channels and notifications', '채널과 알림')],
  [11, c('Console chủ khách sạn', 'Hotel-owner console', '호텔 소유주 콘솔')],
  [12, c('PMS StayFlow', 'StayFlow PMS', 'StayFlow PMS')],
  [13, c('Tài chính và vận hành', 'Finance and operations', '재무와 운영')],
  [14, c('Dữ liệu quy trình với DiFlow', 'Process data with DiFlow', 'DiFlow 프로세스 데이터')],
  [15, c('Tích hợp, bảo mật và triển khai', 'Integration, security and rollout', '연동, 보안, 도입')],
  [16, c('Liên hệ', 'Contact', '문의')],
] as const;

export function ProductContents() {
  const { t } = useCopy();
  return (
    <Page section={sections.contents} n={2} tone="soft">
      <Heading
        title={c('Toàn bộ StayFlow trong 16 trang', 'StayFlow in 16 pages', '16페이지로 보는 StayFlow')}
        intro={c(
          'Nội dung bám theo các bề mặt sản phẩm và nghiệp vụ đang có trong phiên bản 0.1.17.',
          'The content follows the product surfaces and workflows available in version 0.1.17.',
          '버전 0.1.17에서 제공되는 제품 화면과 업무 흐름을 기준으로 구성했습니다.',
        )}
      />
      <div className="product-contents">
        {CONTENTS.map(([n, title]) => (
          <div key={n}>
            <span>{String(n).padStart(2, '0')}</span>
            <strong>{t(title)}</strong>
          </div>
        ))}
      </div>
    </Page>
  );
}

export function ProductOverview() {
  const { t } = useCopy();
  return (
    <Page section={sections.overview} n={3}>
      <Heading
        title={c('Vận hành khách sạn theo một luồng', 'Hotel operations in one flow', '하나의 흐름으로 운영하는 호텔')}
        intro={c(
          'StayFlow đưa yêu cầu của khách, công việc của nhân viên, trạng thái phòng và dữ liệu quản lý về cùng một hệ thống.',
          'StayFlow brings guest requests, staff work, room status and management data into one system.',
          'StayFlow은 고객 요청, 직원 업무, 객실 상태, 관리 데이터를 하나의 시스템으로 모읍니다.',
        )}
      />
      <div className="product-split product-split--media-wide">
        <Shot
          src="console-dashboard.png"
          alt={c(
            'Console StayFlow hiển thị tổng quan vận hành khách sạn',
            'StayFlow console showing the hotel operations overview',
            '호텔 운영 개요를 보여 주는 StayFlow 콘솔',
          )}
        />
        <div className="product-stack">
          <p className="product-statement">
            {t(
              c(
                'Mỗi vai trò có đúng công cụ mình cần, nhưng mọi thay đổi vẫn nối vào cùng hồ sơ lưu trú và cùng tiến trình công việc.',
                'Each role gets the tool it needs, while every change stays connected to the same stay record and work progress.',
                '각 역할은 필요한 도구를 사용하지만 모든 변경 사항은 동일한 투숙 기록과 업무 진행에 연결됩니다.',
              ),
            )}
          </p>
          <CopyList
            items={[
              c(
                'Khách tự khai báo và gửi yêu cầu bằng trình duyệt.',
                'Guests declare information and send requests in the browser.',
                '고객은 브라우저에서 정보를 입력하고 요청을 보냅니다.',
              ),
              c(
                'Lễ tân theo dõi lưu trú, phòng, yêu cầu và nhận/trả phòng.',
                'The front desk follows stays, rooms, requests, check-in and checkout.',
                '프런트는 투숙, 객실, 요청, 체크인과 체크아웃을 관리합니다.',
              ),
              c(
                'Nhân viên nhận việc, trao đổi và báo hoàn thành trên điện thoại.',
                'Staff claim, discuss and complete work on the phone.',
                '직원은 휴대폰에서 업무를 받고 소통하며 완료합니다.',
              ),
              c(
                'Chủ khách sạn cấu hình, giám sát và xem báo cáo từ Console.',
                'Hotel owners configure, monitor and review reports in the console.',
                '호텔 소유주는 콘솔에서 설정, 모니터링, 보고서 확인을 수행합니다.',
              ),
            ]}
          />
        </div>
      </div>
    </Page>
  );
}

export function ProductSurfaces() {
  const { t } = useCopy();
  const items = [
    [
      'guest-welcome.png',
      c('Khách lưu trú', 'Guest', '투숙객'),
      c(
        'Không cần cài ứng dụng. Mở bằng QR hoặc đường dẫn.',
        'No app install. Open by QR or link.',
        '앱 설치 없이 QR 또는 링크로 엽니다.',
      ),
    ],
    [
      'extension-rooms.png',
      c('Lễ tân', 'Front desk', '프런트'),
      c(
        'Tiện ích Chrome chạy ngay tại máy quầy.',
        'Chrome extension on the counter computer.',
        '카운터 컴퓨터에서 실행되는 Chrome 확장 프로그램입니다.',
      ),
    ],
    [
      'mobile-home.png',
      c('Nhân viên', 'Staff', '직원'),
      c(
        'Ứng dụng Mobile cho ca trực, việc và kênh nội bộ.',
        'Mobile app for shifts, tasks and internal channels.',
        '근무조, 업무, 내부 채널을 위한 모바일 앱입니다.',
      ),
    ],
    [
      'console-rooms.webp',
      c('Chủ khách sạn', 'Hotel owner', '호텔 소유주'),
      c(
        'Console web cho cấu hình, theo dõi và quản trị.',
        'Web console for setup, monitoring and administration.',
        '설정, 모니터링, 관리를 위한 웹 콘솔입니다.',
      ),
    ],
  ] as const;
  return (
    <Page section={sections.surfaces} n={4} tone="soft">
      <Heading
        title={c('Bốn vai trò, cùng một dữ liệu', 'Four roles, shared data', '네 역할, 하나의 데이터')}
        intro={c(
          'Giao diện thay đổi theo bối cảnh sử dụng; dữ liệu vận hành không bị chia cắt theo thiết bị.',
          'The interface changes with the work context; operational data does not split by device.',
          '업무 상황에 따라 화면은 달라지지만 운영 데이터는 기기별로 분리되지 않습니다.',
        )}
      />
      <div className="product-surface-grid">
        {items.map(([src, title, body]) => (
          <article key={src}>
            <Shot src={src} alt={title} />
            <div>
              <h3>{t(title)}</h3>
              <p>{t(body)}</p>
            </div>
          </article>
        ))}
      </div>
    </Page>
  );
}

export function ProductGuest() {
  return (
    <Page section={sections.guest} n={5}>
      <Heading
        title={c(
          'Khách chủ động trước khi tới quầy',
          'Guests prepare before the counter',
          '프런트 도착 전 고객이 직접 준비',
        )}
        intro={c(
          'Trang web khách hỗ trợ khai báo đoàn, rà soát thông tin, tạo QR nhận phòng và tiếp tục dùng dịch vụ trong thời gian lưu trú.',
          'The guest web supports group declarations, review, check-in QR creation and services during the stay.',
          '고객 웹은 단체 정보 입력, 확인, 체크인 QR 생성, 투숙 중 서비스를 지원합니다.',
        )}
      />
      <div className="product-phone-row">
        <Shot
          src="guest-welcome.png"
          alt={c('Màn bắt đầu khai báo lưu trú', 'Start of the stay declaration', '투숙 정보 입력 시작 화면')}
        />
        <Shot
          src="guest-review.png"
          alt={c('Màn rà soát thông tin đoàn', 'Group details review', '단체 정보 확인 화면')}
        />
        <Shot
          src="guest-qr.png"
          alt={c(
            'Mã QR nhận phòng sau khi hoàn tất khai báo',
            'Check-in QR after completing the declaration',
            '정보 입력 완료 후 체크인 QR',
          )}
        />
        <div className="product-stack product-stack--compact">
          <CopyList
            items={[
              c(
                'Mở trực tiếp trên trình duyệt, không bắt buộc cài app.',
                'Opens directly in the browser; no app installation required.',
                '브라우저에서 바로 열리며 앱 설치가 필요하지 않습니다.',
              ),
              c(
                'Khai báo người đại diện và thành viên đi cùng.',
                'Declare the representative and accompanying guests.',
                '대표자와 동행 투숙객 정보를 입력합니다.',
              ),
              c(
                'Rà soát lại trước khi gửi cho khách sạn.',
                'Review everything before sending it to the hotel.',
                '호텔로 보내기 전에 내용을 확인합니다.',
              ),
              c(
                'Sau nhận phòng, gửi yêu cầu dịch vụ và theo dõi trạng thái.',
                'After check-in, send service requests and follow their status.',
                '체크인 후 서비스 요청을 보내고 상태를 확인합니다.',
              ),
            ]}
          />
        </div>
      </div>
    </Page>
  );
}

export function ProductFrontDesk() {
  return (
    <Page section={sections.frontDesk} n={6} tone="soft">
      <Heading
        title={c(
          'Lễ tân làm việc ngay trên thanh bên',
          'Front desk works in the side panel',
          '프런트는 사이드 패널에서 바로 작업',
        )}
        intro={c(
          'Tiện ích Chrome đặt sơ đồ phòng, hồ sơ lưu trú, yêu cầu, nhân viên và thông báo cạnh màn hình làm việc hiện tại.',
          'The Chrome extension places rooms, stays, requests, staff and notifications beside the current workspace.',
          'Chrome 확장 프로그램은 객실, 투숙, 요청, 직원, 알림을 기존 업무 화면 옆에 배치합니다.',
        )}
      />
      <div className="product-split product-split--equal">
        <Shot
          src="extension-rooms.png"
          alt={c(
            'Sơ đồ phòng trong tiện ích lễ tân',
            'Room board in the front-desk extension',
            '프런트 확장 프로그램의 객실 현황',
          )}
        />
        <Shot
          src="extension-requests.png"
          alt={c(
            'Danh sách yêu cầu và công việc trong tiện ích lễ tân',
            'Requests and tasks in the front-desk extension',
            '프런트 확장 프로그램의 요청과 업무 목록',
          )}
        />
      </div>
      <Pillars
        items={[
          {
            title: c('Lưu trú', 'Stays', '투숙'),
            body: c(
              'Tìm phòng, khách, mã lưu trú và trạng thái sử dụng.',
              'Find rooms, guests, stay codes and occupancy state.',
              '객실, 고객, 투숙 코드, 이용 상태를 찾습니다.',
            ),
          },
          {
            title: c('Yêu cầu', 'Requests', '요청'),
            body: c(
              'Tạo, giao, theo dõi và xử lý việc từ khách hoặc nội bộ.',
              'Create, assign, follow and resolve guest or internal work.',
              '고객 또는 내부 업무를 생성, 배정, 추적, 처리합니다.',
            ),
          },
          {
            title: c('Ca thu ngân', 'Cash shift', '현금 근무조'),
            body: c(
              'Mở ca, ghi nhận tiền khách và bàn giao theo quyền.',
              'Open a shift, record guest cash and hand it over by permission.',
              '권한에 따라 근무조를 열고 고객 현금과 인계를 기록합니다.',
            ),
          },
        ]}
      />
    </Page>
  );
}

export function ProductStay() {
  const { t } = useCopy();
  return (
    <Page section={sections.stay} n={7}>
      <Heading
        title={c(
          'Một hồ sơ từ nhận phòng đến trả phòng',
          'One record from arrival to departure',
          '도착부터 퇴실까지 하나의 기록',
        )}
        intro={c(
          'StayFlow giữ thông tin khách, phòng, khoản thu, yêu cầu và tiến trình trả phòng trong cùng hồ sơ lưu trú.',
          'StayFlow keeps guests, rooms, payments, requests and checkout progress in the same stay record.',
          'StayFlow은 고객, 객실, 결제, 요청, 체크아웃 진행을 하나의 투숙 기록에 유지합니다.',
        )}
      />
      <div className="product-split product-split--media-wide product-split--reverse">
        <div className="product-stack">
          <CopyList
            items={[
              c(
                'Tiếp nhận khách đặt trước, khách đoàn hoặc khách vãng lai.',
                'Receive booked arrivals, groups or walk-in guests.',
                '예약 고객, 단체 고객, 워크인 고객을 접수합니다.',
              ),
              c(
                'Chọn phòng, xác nhận thông tin và phát QR sử dụng dịch vụ.',
                'Choose rooms, confirm details and issue the service QR.',
                '객실을 선택하고 정보를 확인한 뒤 서비스 QR을 발급합니다.',
              ),
              c(
                'Theo dõi folio, tiền khách nộp và khoản phát sinh trong lưu trú.',
                'Follow the folio, guest cash and charges during the stay.',
                '투숙 중 폴리오, 고객 현금, 추가 비용을 추적합니다.',
              ),
              c(
                'Kiểm buồng, xác nhận phí và hoàn tất trả phòng theo tiến trình.',
                'Inspect the room, confirm charges and complete checkout as a workflow.',
                '객실 점검, 비용 확인, 체크아웃 완료를 흐름으로 처리합니다.',
              ),
            ]}
          />
          <p className="product-note">
            {t(
              c(
                'Các bước hiển thị theo trạng thái thực tế; người dùng chỉ thấy hành động phù hợp với quyền và giai đoạn hiện tại.',
                'Steps follow the real state; users only see actions allowed by their permission and current stage.',
                '단계는 실제 상태를 따르며 사용자는 권한과 현재 단계에 맞는 작업만 볼 수 있습니다.',
              ),
            )}
          </p>
        </div>
        <Shot
          src="extension-stay-detail.png"
          alt={c(
            'Chi tiết hồ sơ lưu trú trên tiện ích lễ tân',
            'Stay details in the front-desk extension',
            '프런트 확장 프로그램의 투숙 상세',
          )}
        />
      </div>
    </Page>
  );
}

export function ProductStaff() {
  const { t } = useCopy();
  return (
    <Page section={sections.staff} n={8} tone="soft">
      <Heading
        title={c('Nhân viên mang ca trực trong túi', 'The shift stays in every pocket', '근무조를 주머니 속에')}
        intro={c(
          'Ứng dụng Mobile tập trung ca làm việc, danh sách việc, chi tiết xử lý, kênh nội bộ và thông báo trên một thiết bị.',
          'The mobile app brings shifts, tasks, work details, internal channels and notifications onto one device.',
          '모바일 앱은 근무조, 업무 목록, 처리 상세, 내부 채널, 알림을 한 기기에 모읍니다.',
        )}
      />
      <div className="product-phone-feature">
        <Shot src="mobile-home.png" alt={c('Trang chủ ứng dụng nhân viên', 'Staff app home', '직원 앱 홈')} />
        <div className="product-stack">
          <h3>
            {t(
              c(
                'Mỗi người thấy đúng phần việc của mình',
                'Each person sees the work that matters',
                '각자 필요한 업무만 확인',
              ),
            )}
          </h3>
          <CopyList
            items={[
              c('Bắt đầu và kết thúc ca làm việc.', 'Start and end a work shift.', '근무조를 시작하고 종료합니다.'),
              c(
                'Xem việc chờ nhận, đang xử lý và đã hoàn thành.',
                'See waiting, active and completed tasks.',
                '대기, 처리 중, 완료 업무를 봅니다.',
              ),
              c(
                'Nhận việc, trả việc hoặc hoàn thành theo quyền.',
                'Claim, return or complete work by permission.',
                '권한에 따라 업무를 받거나 반환하고 완료합니다.',
              ),
              c(
                'Nhận thông báo khi có việc mới hoặc thay đổi quan trọng.',
                'Receive notifications for new work or important changes.',
                '새 업무나 중요한 변경 알림을 받습니다.',
              ),
              c(
                'Mở nhanh kênh bộ phận và bộ đàm bấm-giữ-nói.',
                'Open department channels and push-to-talk quickly.',
                '부서 채널과 눌러서 말하기 무전을 빠르게 엽니다.',
              ),
            ]}
          />
        </div>
        <Shot
          src="mobile-tasks.png"
          alt={c('Danh sách công việc trên ứng dụng nhân viên', 'Task list in the staff app', '직원 앱의 업무 목록')}
        />
      </div>
    </Page>
  );
}

export function ProductTasks() {
  const { t } = useCopy();
  return (
    <Page section={sections.tasks} n={9}>
      <Heading
        title={c(
          'Không chỉ giao việc, còn theo dõi tiến trình',
          'Assign work and follow its progress',
          '업무 배정과 진행 추적을 함께',
        )}
        intro={c(
          'Mỗi yêu cầu có nguồn tạo, người xử lý, thời hạn, lịch sử trạng thái và bằng chứng hoàn thành khi nghiệp vụ yêu cầu.',
          'Every request has an origin, assignee, deadline, state history and completion evidence when the workflow requires it.',
          '각 요청에는 생성 출처, 담당자, 기한, 상태 이력, 필요 시 완료 증빙이 포함됩니다.',
        )}
      />
      <div className="product-split product-split--media-wide">
        <Shot
          src="mobile-task-detail.png"
          alt={c(
            'Chi tiết công việc và tiến trình xử lý trên Mobile',
            'Task details and progress on mobile',
            '모바일의 업무 상세와 처리 진행',
          )}
        />
        <div className="product-flow">
          {[
            c(
              'Khởi tạo từ khách, lễ tân hoặc nội bộ',
              'Created by a guest, front desk or internal team',
              '고객, 프런트 또는 내부 팀에서 생성',
            ),
            c(
              'Gửi tới đúng bộ phận hoặc người được giao',
              'Sent to the right department or assigned person',
              '적절한 부서 또는 담당자에게 전달',
            ),
            c(
              'Nhắc và chuyển tiếp theo chính sách đã cấu hình',
              'Reminded and escalated by configured policy',
              '설정된 정책에 따라 알림과 에스컬레이션',
            ),
            c(
              'Ghi nhận hoàn thành và thông báo bên liên quan',
              'Completion recorded and relevant people notified',
              '완료 기록 후 관련자에게 알림',
            ),
          ].map((item) => (
            <div key={item.en}>
              <span /> <strong>{t(item)}</strong>
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}

export function ProductCommunication() {
  const { t } = useCopy();
  return (
    <Page section={sections.communication} n={10} tone="soft">
      <Heading
        title={c(
          'Trao đổi gắn với nơi công việc diễn ra',
          'Communication stays close to the work',
          '업무 현장과 가까운 커뮤니케이션',
        )}
        intro={c(
          'Kênh bộ phận, tin nhắn, bộ đàm và thông báo giúp nhân viên phối hợp mà không tách khỏi bối cảnh khách sạn.',
          'Department channels, messages, push-to-talk and notifications help staff coordinate without losing the hotel context.',
          '부서 채널, 메시지, 무전, 알림은 호텔 업무 맥락을 유지하며 협업하도록 돕습니다.',
        )}
      />
      <div className="product-communication">
        <article className="product-communication__surface product-communication__surface--mobile">
          <Shot
            src="mobile-channels.png"
            alt={c(
              'Kênh liên lạc bộ phận trong ứng dụng nhân viên',
              'Department channels in the staff app',
              '직원 앱의 부서 채널',
            )}
          />
        </article>

        <div className="product-communication__capabilities">
          <div>
            <h3>{t(c('Kênh theo bộ phận', 'Department channels', '부서 채널'))}</h3>
          </div>
          <div>
            <h3>{t(c('Tin nhắn và tệp', 'Messages and files', '메시지와 파일'))}</h3>
          </div>
          <div>
            <h3>{t(c('Bộ đàm và thông báo', 'Push-to-talk and alerts', '무전과 알림'))}</h3>
          </div>
        </div>

        <article className="product-communication__surface product-communication__surface--extension">
          <Shot
            src="extension-notifications.png"
            alt={c(
              'Thông báo trên tiện ích lễ tân',
              'Notifications in the front-desk extension',
              '프런트 확장 프로그램의 알림',
            )}
          />
        </article>
      </div>
    </Page>
  );
}

export function ProductOwner() {
  return (
    <Page section={sections.owner} n={11}>
      <Heading
        title={c(
          'Chủ khách sạn nhìn thấy toàn cảnh',
          'Owners see the whole operation',
          '호텔 소유주는 운영 전체를 봅니다',
        )}
        intro={c(
          'Console web gom cấu hình khách sạn, phòng, thành viên, quy trình, công việc, hỗ trợ và các màn PMS theo quyền.',
          'The web console brings together hotel setup, rooms, members, workflows, tasks, support and permissioned PMS screens.',
          '웹 콘솔은 호텔 설정, 객실, 구성원, 프로세스, 업무, 지원, 권한별 PMS 화면을 모읍니다.',
        )}
      />
      <div className="product-split product-split--media-wide">
        <Shot
          src="console-rooms.webp"
          alt={c(
            'Trang quản lý phòng trên Console StayFlow',
            'Room management in the StayFlow console',
            'StayFlow 콘솔의 객실 관리',
          )}
        />
        <CopyList
          items={[
            c(
              'Quản lý phòng, hạng phòng, tầng và trạng thái sử dụng.',
              'Manage rooms, room types, floors and operational state.',
              '객실, 객실 유형, 층, 운영 상태를 관리합니다.',
            ),
            c(
              'Quản lý thành viên, vai trò, quyền và lịch sử hoạt động.',
              'Manage members, roles, permissions and activity history.',
              '구성원, 역할, 권한, 활동 이력을 관리합니다.',
            ),
            c(
              'Thiết lập quy trình chuẩn và chính sách nhắc việc.',
              'Configure process standards and reminder policies.',
              '표준 프로세스와 업무 알림 정책을 설정합니다.',
            ),
            c(
              'Theo dõi công việc, thông báo, kênh và yêu cầu hỗ trợ.',
              'Follow tasks, notifications, channels and support requests.',
              '업무, 알림, 채널, 지원 요청을 확인합니다.',
            ),
            c(
              'Chọn đúng khách sạn trong phạm vi tài khoản được phép.',
              'Select the property allowed within the account scope.',
              '계정 권한 범위 내 호텔을 선택합니다.',
            ),
          ]}
        />
      </div>
    </Page>
  );
}

export function ProductPms() {
  const { t } = useCopy();
  return (
    <Page section={sections.pms} n={12} tone="soft">
      <Heading
        title={c('PMS nối đặt phòng với dòng tiền', 'PMS connects bookings to money', 'PMS가 예약과 자금 흐름을 연결')}
        intro={c(
          'Khi vận hành ở chế độ PMS StayFlow, dữ liệu đặt phòng đi xuyên qua giá, folio, thanh toán, quỹ, kho, hóa đơn và báo cáo.',
          'In native StayFlow PMS mode, booking data flows through pricing, folios, payments, cash, inventory, invoices and reports.',
          'StayFlow 기본 PMS 모드에서는 예약 데이터가 요금, 폴리오, 결제, 현금, 재고, 전자세금계산서, 보고서로 이어집니다.',
        )}
      />
      <div className="product-pms-map">
        <div>
          <strong>{t(c('Đặt phòng', 'Bookings', '예약'))}</strong>
          <span>
            {t(
              c('Đặt trước · khách vãng lai · đại lý', 'Reservations · walk-ins · agencies', '예약 · 워크인 · 대행사'),
            )}
          </span>
        </div>
        <div>
          <strong>{t(c('Giá', 'Pricing', '요금'))}</strong>
          <span>
            {t(c('Hạng phòng · mùa · voucher', 'Room types · seasons · vouchers', '객실 유형 · 시즌 · 바우처'))}
          </span>
        </div>
        <div>
          <strong>{t(c('Folio', 'Folio', '폴리오'))}</strong>
          <span>
            {t(c('Tiền phòng · dịch vụ · điều chỉnh', 'Room · service · adjustments', '객실료 · 서비스 · 조정'))}
          </span>
        </div>
        <div>
          <strong>{t(c('Thanh toán', 'Payments', '결제'))}</strong>
          <span>{t(c('Thu · hoàn · công nợ', 'Collection · refund · receivables', '수납 · 환불 · 미수금'))}</span>
        </div>
        <div>
          <strong>{t(c('Vận hành', 'Operations', '운영'))}</strong>
          <span>
            {t(c('Ca tiền · kho · dịch vụ', 'Cash shifts · inventory · service', '현금 근무조 · 재고 · 서비스'))}
          </span>
        </div>
        <div>
          <strong>{t(c('Đầu ra', 'Outputs', '출력'))}</strong>
          <span>
            {t(
              c(
                'Hóa đơn · báo cáo · night audit',
                'Invoices · reports · night audit',
                '전자세금계산서 · 보고서 · 야간 마감',
              ),
            )}
          </span>
        </div>
      </div>
      <p className="product-note product-note--wide">
        {t(
          c(
            'Khách sạn đang dùng PMS ngoài có thể giữ hệ thống hiện tại; StayFlow ẩn các màn tiền không phù hợp và tập trung vào luồng điều phối vận hành.',
            'A property using an external PMS can keep it; StayFlow hides incompatible money screens and focuses on operational coordination.',
            '외부 PMS를 사용하는 호텔은 기존 시스템을 유지할 수 있으며 StayFlow은 맞지 않는 재무 화면을 숨기고 운영 조정에 집중합니다.',
          ),
        )}
      </p>
    </Page>
  );
}

export function ProductOperations() {
  const { t } = useCopy();
  const modules: [Copy, Copy][] = [
    [
      c('Tài chính', 'Finance', '재무'),
      c(
        'Ca thu ngân, sổ quỹ, phải thu và phải trả.',
        'Cash shifts, cash book, receivables and payables.',
        '현금 근무조, 현금 장부, 미수금과 미지급금.',
      ),
    ],
    [
      c('Kho và dịch vụ', 'Inventory and service', '재고와 서비스'),
      c(
        'Nhà cung cấp, mặt hàng, chứng từ kho và đơn dịch vụ.',
        'Suppliers, items, stock documents and service orders.',
        '공급업체, 품목, 재고 문서, 서비스 주문.',
      ),
    ],
    [
      c('Hóa đơn điện tử', 'E-invoices', '전자세금계산서'),
      c(
        'Cấu hình nhà cung cấp, phát hành và theo dõi trạng thái hóa đơn.',
        'Configure the provider, issue invoices and follow their state.',
        '공급자를 설정하고 세금계산서를 발행하며 상태를 추적합니다.',
      ),
    ],
    [
      c('Báo cáo', 'Reports', '보고서'),
      c(
        'Doanh thu, công suất, ADR, RevPAR, tiền, kho, thuế và công nợ.',
        'Revenue, occupancy, ADR, RevPAR, cash, inventory, tax and debt.',
        '매출, 객실 점유율, ADR, RevPAR, 현금, 재고, 세금, 채권·채무.',
      ),
    ],
    [
      c('Ngày kinh doanh', 'Business day', '영업일'),
      c(
        'Danh sách kiểm tra và chốt ngày cho vận hành qua đêm.',
        'Checklist and close for overnight hotel operations.',
        '야간 호텔 운영을 위한 체크리스트와 영업일 마감.',
      ),
    ],
    [
      c('Nhật ký kiểm toán', 'Audit trail', '감사 로그'),
      c(
        'Lịch sử thao tác nghiệp vụ quan trọng theo khách sạn.',
        'History of important business actions within the property.',
        '호텔 범위의 주요 업무 작업 이력.',
      ),
    ],
  ];
  return (
    <Page section={sections.operations} n={13}>
      <Heading
        title={c(
          'Từ quầy thu ngân đến báo cáo quản trị',
          'From the cash desk to management reports',
          '현금 데스크부터 관리 보고서까지',
        )}
        intro={c(
          'Các module PMS chia đúng trách nhiệm nhưng dùng chung dữ liệu đặt phòng, folio và ngày kinh doanh.',
          'PMS modules separate responsibilities while sharing booking, folio and business-day data.',
          'PMS 모듈은 책임을 분리하면서 예약, 폴리오, 영업일 데이터를 함께 사용합니다.',
        )}
      />
      <div className="product-module-list">
        {modules.map(([title, body]) => (
          <article key={title.en}>
            <h3>{t(title)}</h3>
            <p>{t(body)}</p>
          </article>
        ))}
      </div>
    </Page>
  );
}

export function ProductIntelligence() {
  return (
    <Page section={sections.intelligence} n={14} tone="soft">
      <Heading
        title={c(
          'Công việc hằng ngày trở thành dữ liệu quy trình',
          'Daily work becomes process data',
          '일상 업무가 프로세스 데이터로',
        )}
        intro={c(
          'StayFlow ghi nhận các bước nghiệp vụ để DiFlow tái dựng luồng thực tế, theo dõi độ trễ và hỗ trợ phân tích điểm nghẽn.',
          'StayFlow records business steps so DiFlow can reconstruct the real flow, track delays and support bottleneck analysis.',
          'StayFlow은 업무 단계를 기록하고 DiFlow는 실제 흐름을 재구성해 지연과 병목 분석을 지원합니다.',
        )}
      />
      <div className="product-split product-split--media-wide product-split--reverse">
        <div className="product-stack">
          <CopyList
            items={[
              c(
                'Ghi nhận bước từ nhận phòng, yêu cầu dịch vụ và trả phòng.',
                'Record steps from check-in, service requests and checkout.',
                '체크인, 서비스 요청, 체크아웃 단계를 기록합니다.',
              ),
              c(
                'Dựng bản đồ quy trình theo dữ liệu đã phát sinh.',
                'Build process maps from recorded operational data.',
                '기록된 운영 데이터로 프로세스 맵을 만듭니다.',
              ),
              c(
                'So sánh luồng thực tế với quy trình chuẩn đã cấu hình.',
                'Compare the actual flow with the configured standard.',
                '실제 흐름을 설정된 표준 프로세스와 비교합니다.',
              ),
              c(
                'Xem nơi chờ lâu, chuyển giao nhiều hoặc thường lệch chuẩn.',
                'See where work waits, changes hands or deviates from the standard.',
                '대기, 인계, 표준 이탈이 자주 발생하는 지점을 봅니다.',
              ),
              c(
                'Giữ phân tích ở chế độ đọc; thay đổi vận hành vẫn do người có quyền quyết định.',
                'Keep analysis read-only; authorized people decide operational changes.',
                '분석은 읽기 전용이며 운영 변경은 권한 있는 사람이 결정합니다.',
              ),
            ]}
          />
        </div>
        <Shot
          src="diflow.png"
          alt={c(
            'Bản đồ quy trình được tái dựng trong DiFlow',
            'A process map reconstructed in DiFlow',
            'DiFlow에서 재구성된 프로세스 맵',
          )}
        />
      </div>
    </Page>
  );
}

export function ProductPlatform() {
  const { t } = useCopy();
  return (
    <Page section={sections.platform} n={15}>
      <Heading
        title={c('Bắt đầu nhỏ, giữ quyền kiểm soát', 'Start small and stay in control', '작게 시작하고 통제권을 유지')}
        intro={c(
          'StayFlow có thể chạy cùng PMS hiện có hoặc dùng PMS nội bộ, triển khai theo từng quy trình và mở rộng khi đội ngũ đã vận hành ổn định.',
          'StayFlow can run beside an existing PMS or use its native PMS, rolling out process by process as the team becomes ready.',
          'StayFlow은 기존 PMS와 함께 또는 자체 PMS로 운영하며 팀이 준비되는 대로 프로세스별로 도입할 수 있습니다.',
        )}
      />
      <div className="product-platform-grid">
        <article>
          <h3>{t(c('Tích hợp theo bối cảnh', 'Contextual integration', '상황에 맞는 연동'))}</h3>
          <p>
            {t(
              c(
                'Tiện ích lễ tân chạy cạnh PMS ngoài; cấu hình khách sạn quyết định nhóm màn hình được dùng.',
                'The front-desk extension runs beside an external PMS; property configuration controls which screens are used.',
                '프런트 확장 프로그램은 외부 PMS 옆에서 실행되며 호텔 설정이 사용할 화면을 결정합니다.',
              ),
            )}
          </p>
        </article>
        <article>
          <h3>{t(c('Phân quyền theo vai trò', 'Role-based access', '역할 기반 권한'))}</h3>
          <p>
            {t(
              c(
                'Quyền khách sạn, vai trò nhân viên và quyền bổ sung quyết định dữ liệu và hành động nhìn thấy.',
                'Property scope, staff roles and explicit grants determine visible data and actions.',
                '호텔 범위, 직원 역할, 추가 권한이 표시되는 데이터와 작업을 결정합니다.',
              ),
            )}
          </p>
        </article>
        <article>
          <h3>{t(c('Phiên và xác minh', 'Sessions and verification', '세션과 인증'))}</h3>
          <p>
            {t(
              c(
                'Đăng nhập bằng tài khoản, OTP email và quản lý phiên theo từng loại người dùng.',
                'Sign in with account credentials, email OTP and session management per user type.',
                '계정 정보, 이메일 OTP, 사용자 유형별 세션 관리로 로그인합니다.',
              ),
            )}
          </p>
        </article>
        <article>
          <h3>{t(c('Dữ liệu có phạm vi', 'Scoped data', '범위가 있는 데이터'))}</h3>
          <p>
            {t(
              c(
                'Truy vấn và thao tác được giới hạn theo khách sạn, vai trò và quyền đã cấp.',
                'Queries and actions are limited by property, role and granted permissions.',
                '조회와 작업은 호텔, 역할, 부여된 권한으로 제한됩니다.',
              ),
            )}
          </p>
        </article>
        <article>
          <h3>{t(c('Theo dõi thay đổi', 'Change traceability', '변경 추적'))}</h3>
          <p>
            {t(
              c(
                'Thông báo, lịch sử công việc và audit trail giúp lần lại các bước quan trọng.',
                'Notifications, task history and audit trails make important steps traceable.',
                '알림, 업무 이력, 감사 로그로 주요 단계를 추적합니다.',
              ),
            )}
          </p>
        </article>
      </div>
      <div className="product-rollout">
        <strong>{t(c('Khảo sát một quy trình', 'Study one process', '하나의 프로세스 조사'))}</strong>
        <span>
          {t(
            c(
              '→ Cấu hình vai trò và dữ liệu → Chạy thử trong phạm vi nhỏ → Đo, điều chỉnh và mở rộng',
              '→ Configure roles and data → Pilot in a small scope → Measure, adjust and expand',
              '→ 역할과 데이터 설정 → 작은 범위에서 파일럿 → 측정, 조정, 확장',
            ),
          )}
        </span>
      </div>
    </Page>
  );
}

export function ProductContact() {
  const { t } = useCopy();
  return (
    <Page section={sections.contact} n={16} tone="dark">
      <div className="product-contact">
        <Brand inverse />
        <div>
          <h2>
            {t(
              c(
                'Bắt đầu từ một luồng đang cần rõ hơn',
                'Start with one flow that needs clarity',
                '더 명확해져야 할 하나의 흐름에서 시작',
              ),
            )}
          </h2>
          <p>
            {t(
              c(
                'Chọn một quy trình cụ thể tại khách sạn. Đội ngũ StayFlow sẽ cùng rà soát vai trò, dữ liệu và cách triển khai phù hợp.',
                'Choose one concrete hotel process. The StayFlow team will review the roles, data and suitable rollout with you.',
                '호텔의 구체적인 프로세스 하나를 선택하세요. StayFlow 팀이 역할, 데이터, 적합한 도입 방식을 함께 검토합니다.',
              ),
            )}
          </p>
        </div>
        <div className="product-contact__info">
          <div>
            <span>Website</span>
            <strong>https://room.diid.vn</strong>
          </div>
          <div>
            <span>Email</span>
            <strong>info@diid.vn</strong>
          </div>
          <div>
            <span>{t(c('Địa chỉ', 'Address', '주소'))}</span>
            <strong>
              {t(
                c(
                  '188 Đường 30 tháng 4, Phường Hòa Cường, Thành phố Đà Nẵng, Việt Nam',
                  '188 30 Thang 4 Street, Hoa Cuong Ward, Da Nang City, Vietnam',
                  '베트남 다낭시 호아끄엉동 30 탕 4 거리 188',
                ),
              )}
            </strong>
          </div>
        </div>
        <div className="product-contact__legal">
          <span>{t(LEGAL_NAME as Copy)}</span>
          <span>© 2026 DiiD · StayFlow v0.1.17</span>
        </div>
      </div>
    </Page>
  );
}
