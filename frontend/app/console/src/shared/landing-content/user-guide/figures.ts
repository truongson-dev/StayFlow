import type { Lang } from '../../landing-i18n';
import type { GuideTopic } from '../../landing-routing';
import type { DocImage } from '../document';

/* Screenshots are language-neutral (the apps show Vietnamese UI), so they live
   apart from the translated text; only the alt text is localized. Captured from
   the dev seed with real-looking personal rows blurred. */

type Shot = { src: string; frame: NonNullable<DocImage['frame']>; alt: Record<Lang, string> };
/** `after` is the index of the block the figure follows; omitted means the section end. */
type Placement = { section: string; after?: number; images: Shot[] };

const shot = (src: string, frame: Shot['frame'], vi: string, en: string, ko: string): Shot => ({
  src: `/guide/${src}`,
  frame,
  alt: { vi, en, ko },
});

const shots = {
  consoleLogin: shot(
    'console-login.webp',
    'screen',
    'Trang quản trị: màn hình đăng nhập của chủ cơ sở',
    'Admin site: owner sign-in screen',
    '관리 사이트: 시설 소유주 로그인 화면',
  ),
  consoleOverview: shot(
    'console-rooms-overview.webp',
    'screen',
    'Trang quản trị: mục Phòng sau khi đăng nhập',
    'Admin site: the Rooms (Phòng) section after signing in',
    '관리 사이트: 로그인 후 객실(Phòng) 메뉴',
  ),
  consoleProperty: shot(
    'console-property.webp',
    'inset',
    'Trang quản trị: tên cơ sở đang chọn và các mục chính',
    'Admin site: the selected property name and the main sections',
    '관리 사이트: 선택한 시설 이름과 주요 메뉴',
  ),
  consoleRooms: shot(
    'console-rooms.webp',
    'screen',
    'Trang quản trị: danh sách phòng',
    'Admin site: room list',
    '관리 사이트: 객실 목록',
  ),
  consoleMembers: shot(
    'console-members.webp',
    'screen',
    'Trang quản trị: danh sách nhân viên trong mục Thành viên',
    'Admin site: staff list under Members (Thành viên)',
    '관리 사이트: 구성원(Thành viên) 메뉴의 직원 목록',
  ),
  consolePermissions: shot(
    'console-permissions.webp',
    'screen',
    'Trang quản trị: các quyền của một nhân viên',
    'Admin site: the permissions of one staff member',
    '관리 사이트: 한 직원의 권한',
  ),
  extLogin: shot(
    'extension-login.webp',
    'phone',
    'Tiện ích lễ tân: màn hình đăng nhập của nhân viên',
    'Front-desk tool: staff sign-in screen',
    '프런트 도구: 직원 로그인 화면',
  ),
  extOtp: shot(
    'extension-otp.webp',
    'phone',
    'Tiện ích lễ tân: nhập mã xác minh 6 chữ số nhận qua email',
    'Front-desk tool: entering the 6-digit verification code from your email',
    '프런트 도구: 이메일로 받은 6자리 인증 코드 입력',
  ),
  extHome: shot(
    'extension-home.webp',
    'phone',
    'Tiện ích lễ tân: sơ đồ các phòng trong mục Lưu trú',
    'Front-desk tool: map of rooms under Stays (Lưu trú)',
    '프런트 도구: 숙박(Lưu trú) 메뉴의 객실 배치도',
  ),
  extStayCreate: shot(
    'extension-stay-create.webp',
    'phone',
    'Tiện ích lễ tân: chọn phòng và nhập giờ nhận, giờ trả phòng',
    'Front-desk tool: choosing a room and entering check-in and check-out times',
    '프런트 도구: 객실 선택과 체크인·체크아웃 시간 입력',
  ),
  extStayDetail: shot(
    'extension-stay-detail.webp',
    'phone',
    'Tiện ích lễ tân: chi tiết lượt lưu trú, có nút hiện mã QR',
    'Front-desk tool: stay details with the button that shows the QR code',
    '프런트 도구: QR 코드 표시 버튼이 있는 숙박 상세',
  ),
  extQrPrint: shot(
    'extension-qr-print.webp',
    'phone',
    'Tiện ích lễ tân: mã QR của khách, có nút In và Tải PDF',
    'Front-desk tool: the guest’s QR code with Print and Download PDF buttons',
    '프런트 도구: 인쇄 및 PDF 다운로드 버튼이 있는 투숙객 QR 코드',
  ),
  extDispatch: shot(
    'extension-dispatch.webp',
    'phone',
    'Tiện ích lễ tân: mục Điều phối, nơi giao việc, gồm nhân viên và công việc',
    'Front-desk tool: the Dispatch (Điều phối) section, where you assign tasks, showing staff and tasks',
    '프런트 도구: 업무를 배정하는 배정(Điều phối) 메뉴, 직원과 업무 표시',
  ),
  extSettings: shot(
    'extension-settings.webp',
    'phone',
    'Tiện ích lễ tân: Cài đặt, nơi bật/tắt âm thanh thông báo và gửi yêu cầu hỗ trợ',
    'Front-desk tool: Settings, where you turn notification sound on or off and send support requests',
    '프런트 도구: 알림음 켜기/끄기와 지원 요청을 하는 설정 화면',
  ),
  extPmsOnboarding: shot(
    'extension-pms-onboarding.webp',
    'phone',
    'Tiện ích lễ tân: thiết lập lần đầu khi kết nối phần mềm quản lý khách sạn',
    'Front-desk tool: first-time setup when connecting your hotel management software',
    '프런트 도구: 호텔 관리 소프트웨어 연결 시 최초 설정',
  ),
  extPmsSync: shot(
    'extension-pms-sync.webp',
    'phone',
    'Tiện ích lễ tân: trạng thái phòng được cập nhật tự động từ phần mềm quản lý khách sạn',
    'Front-desk tool: room statuses updated automatically from your hotel management software',
    '프런트 도구: 호텔 관리 소프트웨어에서 자동으로 가져온 객실 상태',
  ),
  mobileShiftReview: shot(
    'mobile-shift-review.png',
    'phone',
    'Ứng dụng nhân viên: ca làm việc, kênh liên lạc và công việc đang xử lý',
    'Staff app: current shift, communication channels and assigned work',
    '직원 앱: 현재 근무, 연락 채널 및 진행 중인 업무',
  ),
  mobileHome: shot(
    'mobile-home.webp',
    'bare',
    'Ứng dụng nhân viên: ca làm việc hiện tại và nút bộ đàm nhanh',
    'Staff app: your current shift and the quick walkie-talkie button',
    '직원 앱: 현재 근무와 빠른 무전 버튼',
  ),
  mobileChannels: shot(
    'mobile-channels.webp',
    'phone',
    'Ứng dụng nhân viên: các kênh nội bộ và kênh bộ đàm',
    'Staff app: internal channels and walkie-talkie channels',
    '직원 앱: 내부 채널과 무전 채널',
  ),
  mobileWalkie: shot(
    'mobile-walkie-talkie.webp',
    'phone',
    'Ứng dụng nhân viên: vào bộ đàm của một kênh',
    'Staff app: joining a channel’s walkie-talkie',
    '직원 앱: 채널 무전 참여',
  ),
  guestRequestCreate: shot(
    'guest-service-create.png',
    'phone',
    'Gửi yêu cầu dịch vụ — giao diện StayFlow với dữ liệu minh họa',
    'Send a service request — StayFlow interface with demo data',
    '서비스 요청 보내기 — 데모 데이터가 포함된 StayFlow 화면',
  ),
  guestRequestProgress: shot(
    'guest-service-progress.png',
    'phone',
    'Theo dõi tiến độ xử lý — giao diện StayFlow với dữ liệu minh họa',
    'Track request progress — StayFlow interface with demo data',
    '요청 처리 진행 상황 — 데모 데이터가 포함된 StayFlow 화면',
  ),
  guestRequestChat: shot(
    'guest-service-chat.png',
    'phone',
    'Nhắn với nhân viên trong yêu cầu — giao diện StayFlow với dữ liệu minh họa',
    'Message staff within a request — StayFlow interface with demo data',
    '요청 내 직원과 대화 — 데모 데이터가 포함된 StayFlow 화면',
  ),
  guestLanding: shot(
    'guest-landing.webp',
    'phone',
    'Trang dịch vụ cho khách: quét mã QR để kết nối với phòng',
    'Guest service page: scan the QR code to connect to your room',
    '투숙객 서비스 페이지: QR 코드를 스캔해 객실에 연결',
  ),
};

export const GUIDE_FIGURES: Record<GuideTopic, Placement[]> = {
  console: [
    { section: 'dang-nhap', after: 1, images: [shots.consoleLogin] },
    { section: 'chon-co-so', after: 1, images: [shots.consoleProperty] },
    { section: 'thanh-vien', after: 1, images: [shots.consoleMembers] },
    { section: 'phan-quyen', after: 1, images: [shots.consolePermissions] },
    { section: 'phong', after: 1, images: [shots.consoleRooms] },
  ],
  extension: [
    { section: 'dang-nhap', after: 1, images: [shots.extLogin, shots.extOtp] },
    { section: 'luu-tru', after: 1, images: [shots.extHome, shots.extStayCreate] },
    { section: 'ma-qr', after: 1, images: [shots.extStayDetail, shots.extQrPrint] },
    { section: 'dieu-phoi', after: 2, images: [shots.extDispatch] },
    { section: 'thong-bao', images: [shots.extSettings] },
    { section: 'pms', after: 5, images: [shots.extPmsOnboarding] },
    { section: 'pms', after: 11, images: [shots.extPmsSync] },
  ],
  mobile: [
    { section: 'ca-lam-viec', after: 2, images: [shots.mobileHome] },
    { section: 'bo-dam', after: 1, images: [shots.mobileChannels, shots.mobileWalkie] },
  ],
  guest: [{ section: 'quet-qr', after: 1, images: [shots.guestLanding] }],
  support: [],
};

export const GUIDE_CARD_IMAGES: Partial<Record<GuideTopic, Shot>> = {
  console: shots.consoleOverview,
  extension: shots.extHome,
  mobile: shots.mobileHome,
  guest: shots.guestLanding,
};

/** Landing product tour: what each product looks like, one tab per guide topic. */
export const PRODUCT_TOUR_SHOTS: Partial<Record<GuideTopic, Shot[]>> = {
  guest: [shots.guestRequestCreate, shots.guestRequestProgress, shots.guestRequestChat],
  extension: [shots.extHome, shots.extStayDetail, shots.extDispatch],
  mobile: [shots.mobileShiftReview, shots.mobileChannels, shots.mobileWalkie],
  console: [shots.consoleOverview, shots.consoleMembers, shots.consolePermissions],
};

/** Supporting views are independent of the timed feature; labels describe the actual screen. */
export const PRODUCT_TOUR_RELATED: Partial<Record<GuideTopic, Shot[]>> = {
  guest: [
    shot('guest-prearrival-review.png', 'phone', 'Khai báo trước khi đến', 'Before arrival', '도착 전 신고'),
    shot(
      'guest-room-preference-review.png',
      'phone',
      'Chọn loại phòng mong muốn',
      'Room preferences',
      '희망 객실 유형',
    ),
  ],
  extension: [
    { ...shots.extStayCreate, alt: { vi: 'Tạo lượt lưu trú', en: 'Create a stay', ko: '숙박 생성' } },
    { ...shots.extPmsSync, alt: { vi: 'Đồng bộ trạng thái phòng', en: 'Room status sync', ko: '객실 상태 동기화' } },
  ],
  mobile: [
    { ...shots.mobileChannels, alt: { vi: 'Kênh trao đổi nội bộ', en: 'Team channels', ko: '팀 채널' } },
    { ...shots.mobileWalkie, alt: { vi: 'Bộ đàm trong ca', en: 'Shift walkie-talkie', ko: '근무 중 무전' } },
  ],
  console: [
    { ...shots.consoleRooms, alt: { vi: 'Danh sách phòng', en: 'Room list', ko: '객실 목록' } },
    { ...shots.consoleMembers, alt: { vi: 'Đội ngũ nhân viên', en: 'Staff directory', ko: '직원 목록' } },
  ],
};

export const localizeShot = (s: Shot, lang: Lang): DocImage => ({ src: s.src, frame: s.frame, alt: s.alt[lang] });
