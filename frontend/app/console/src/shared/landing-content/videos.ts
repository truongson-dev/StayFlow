/* Demo videos published on the StayFlow YouTube channel. The videos are recorded in Vietnamese,
   so titles stay untranslated in every language; only the surrounding copy is localized. */

/** `thumbnail` is the file name (without extension) of the local still in `public/thumbnails`. */
export type DemoVideo = { id: string; title: string; thumbnail: string };

export const YOUTUBE_CHANNEL_URL = 'https://www.youtube.com/@diidvn';

export const DEMO_VIDEOS = {
  requestsAccountable: {
    id: 'wxl4xIoGIAg',
    thumbnail: 'requests-accountable',
    title: 'Quản lý khách sạn: mọi yêu cầu của khách có người nhận, có thời hạn, có bằng chứng',
  },
  getStarted: {
    id: 'm1Y3uFtdHdY',
    thumbnail: 'get-started',
    title: 'Bắt đầu với StayFlow: đăng nhập lần đầu và khai báo thông tin khách sạn',
  },
  declareRooms: {
    id: '6N-qEbCM9Pk',
    thumbnail: 'declare-rooms',
    title: 'Khai báo phòng: tầng, hạng phòng và danh sách phòng',
  },
  staffAccounts: {
    id: 'MJWeMieaRrc',
    thumbnail: 'staff-accounts',
    title: 'Tạo tài khoản nhân viên: đúng vai trò, đúng quyền',
  },
  frontDeskExtension: {
    id: 'GD0SNFPV4k4',
    thumbnail: 'front-desk-extension',
    title: 'Tiện ích lễ tân: cài trên Chrome, đăng nhập và bắt đầu ca',
  },
  staffApp: {
    id: 'uhw0LFP25S8',
    thumbnail: 'staff-app',
    title: 'App nhân viên: cài app, đăng nhập và vào ca trên Android',
  },
  guestSelfCheckIn: {
    id: '5956-Jud77k',
    thumbnail: 'guest-self-check-in',
    title: 'Nhận phòng không chờ đợi: khách tự khai báo trước khi đến',
  },
  guestRequests: { id: 'DuesNMAViok', thumbnail: 'guest-requests', title: 'Phục vụ yêu cầu khách lưu trú' },
  checkoutHousekeeping: {
    id: 'fnq9uoM70Ww',
    thumbnail: 'checkout-housekeeping',
    title: 'Trả phòng & buồng phòng: phòng sẵn sàng đón khách mới',
  },
  roomIncident: {
    id: 'WdnuzmMDxoE',
    thumbnail: 'room-incident',
    title: 'Xử lý sự cố phòng: từ tiếp nhận đến nghiệm thu',
  },
  nightAudit: {
    id: 'lE2-m1NbcM8',
    thumbnail: 'night-audit',
    title: 'Chốt ca & kiểm toán cuối ngày: số liệu minh bạch mỗi đêm',
  },
  bottlenecks: {
    id: 'JLXY6cg0cYs',
    thumbnail: 'bottlenecks',
    title: 'Tìm điểm nghẽn quy trình: biết ngay khâu nào đang chậm',
  },
} satisfies Record<string, DemoVideo>;

export type LandingVideo = DemoVideo & { label: string; summary: string };

/** Videos the landing page offers, in display order; the first one is shown on load. Every other video lives in
    the user guide and on the channel. `label` is the short name on the picker; the full title stays on the player. */
export const LANDING_VIDEOS: LandingVideo[] = [
  {
    ...DEMO_VIDEOS.requestsAccountable,
    label: 'Tiếp nhận yêu cầu của khách',
    summary: 'Từ khách gửi yêu cầu đến nhân viên xác nhận hoàn thành.',
  },
  {
    ...DEMO_VIDEOS.guestSelfCheckIn,
    label: 'Nhận phòng nhanh gọn',
    summary: 'Khách tự khai báo thông tin trước khi đến để lễ tân chuẩn bị nhận phòng.',
  },
  {
    ...DEMO_VIDEOS.checkoutHousekeeping,
    label: 'Trả phòng & buồng phòng',
    summary: 'Theo dõi công việc sau khi khách trả phòng, chuẩn bị đón khách mới.',
  },
  {
    ...DEMO_VIDEOS.roomIncident,
    label: 'Xử lý sự cố phòng',
    summary: 'Theo dõi sự cố từ tiếp nhận, phân công đến nghiệm thu.',
  },
  {
    ...DEMO_VIDEOS.nightAudit,
    label: 'Chốt ca & kiểm toán',
    summary: 'Xem quy trình chốt ca và kiểm tra số liệu cuối ngày.',
  },
  {
    ...DEMO_VIDEOS.bottlenecks,
    label: 'Tìm điểm nghẽn vận hành',
    summary: 'Theo dõi quy trình để nhận biết khâu đang chậm.',
  },
];
