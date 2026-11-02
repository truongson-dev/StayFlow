import type { OnboardingStep } from '@di/ui';
import type { ConsoleNavigationItem } from '@/widgets/console-shell';

/** Routes stay in App; DiUI receives only presentation and never runs hotel actions. */
export type ConsoleTourStep = OnboardingStep & { destination?: string };
type TourContext = {
  permissions?: readonly string[];
  manager?: boolean;
  agencyCanManageMembers?: boolean;
};
type Example = NonNullable<OnboardingStep['example']>;
const sample = (rows: readonly (readonly [string, string])[], note?: string): Example => ({
  rows: rows.map(([label, value]) => ({ label, value })),
  note,
});

/** The existing menu and effective grants jointly bound the guide; examples never grant an action. */
export function consoleOnboardingSteps(
  type: string,
  navigation: readonly ConsoleNavigationItem[],
  context: TourContext = {},
): ConsoleTourStep[] {
  const steps: ConsoleTourStep[] = [];
  const permitted = (codes: readonly string[]) => codes.every((code) => context.permissions?.includes(code));
  const chapter = (id: string, title: string) => ({ id, title });
  const add = (
    id: string,
    title: string,
    description: string,
    section: { id: string; title: string },
    destination?: string,
    targetId?: string,
    required: readonly string[] = [],
    example?: Example,
  ) => {
    if (destination && !navigation.some((item) => item.path === destination)) return;
    if (!permitted(required)) return;
    steps.push({
      id: `console:${id}`,
      title,
      description,
      chapter: section,
      destination,
      targetId: targetId ?? (destination ? `console:${destination}` : 'console:help'),
      example,
    });
  };
  if (type === 'ADMIN') {
    const operations = chapter('platform', 'Khách hàng và đối tác');
    const catalog = chapter('catalog', 'Gói và phạm vi tính năng');
    const system = chapter('system', 'Quản trị và hỗ trợ');
    add(
      'admin-clients',
      'Toàn bộ khách hàng',
      'Tìm cơ sở và chủ khách sạn trong phạm vi quản trị.',
      operations,
      '/admin/clients',
    );
    add(
      'admin-client-detail',
      'Thông tin từng khách hàng',
      'Mở khách hàng để xem liên hệ và tình trạng cơ sở.',
      operations,
      '/admin/clients',
      'console:clients',
      [],
      sample([
        ['Khách hàng mẫu', 'Chủ khách sạn'],
        ['Phạm vi', 'Các cơ sở được quản lý'],
      ]),
    );
    add(
      'admin-agencies',
      'Tổ chức Agency',
      'Mỗi Agency có đội ngũ và khách hàng riêng. Quản trị tài khoản trong đúng tổ chức.',
      operations,
      '/admin/agencies',
    );
    add(
      'admin-feature-price',
      'Định giá từng cụm tính năng',
      'Tạo cụm kinh doanh độc lập và giá niêm yết; khách chọn cụm để sử dụng.',
      catalog,
      '/admin/subscriptions',
      'console:subscription-catalog',
      [],
      sample([
        ['Loại lựa chọn', 'Cụm tính năng'],
        ['Giá', 'Theo bảng giá Admin'],
      ]),
    );
    add(
      'admin-combos',
      'Combo là lựa chọn nhanh',
      'Starter, Pro và Business có giá combo. Bỏ một cụm sẽ tính lại theo giá chọn lẻ.',
      catalog,
      '/admin/subscriptions',
      'console:subscription-catalog',
      [],
      sample([
        ['Giữ combo', 'Giá combo ưu đãi'],
        ['Thêm cụm', 'Cộng giá cụm'],
        ['Bỏ cụm', 'Chuyển sang giá chọn lẻ'],
      ]),
    );
    add(
      'admin-entitlements',
      'Entitlement quyết định phạm vi',
      'Gói giới hạn các tính năng được dùng; quyền tài khoản vẫn giới hạn thao tác của từng người.',
      catalog,
      '/admin/subscriptions',
      'console:subscription-catalog',
      [],
      sample([
        ['Gói', 'Cho phép tính năng'],
        ['Tài khoản', 'Cho phép thao tác'],
        ['Quyền thực tế', 'Phải đáp ứng cả hai'],
      ]),
    );
    add(
      'admin-capacity',
      'Hạn mức dùng chung trong gói',
      'Số cơ sở, phòng và nhân viên được cộng trên các cơ sở thuộc cùng gói.',
      catalog,
      '/admin/subscriptions',
      'console:subscription-catalog',
      [],
      sample([
        ['Cơ sở', 'Theo hạn mức gói'],
        ['Phòng và nhân viên', 'Tổng cộng các cơ sở'],
      ]),
    );
    add(
      'admin-payment-qr',
      'QR thanh toán do Admin quản lý',
      'Quản lý QR công ty và QR phụ cho Agency. Ngân hàng xử lý giao dịch; StayFlow chỉ quản lý QR.',
      catalog,
      '/admin/subscriptions',
      'console:subscription-tabs',
      ['admin.agency.update'],
    );
    add(
      'admin-permissions',
      'Phân quyền tài khoản',
      'Xem quyền hiện có trước khi cấp hoặc thu hồi. Quyền hệ thống và quyền trong Agency có phạm vi riêng.',
      system,
      '/admin/permissions',
      undefined,
      ['admin.permission.read', 'admin.access.read'],
    );
    add(
      'admin-support',
      'Tiếp nhận ticket hỗ trợ',
      'Xem hội thoại và bên đang xử lý; chuyển hoặc hoàn tất khi đã giải quyết.',
      system,
      '/admin/tickets',
    );
    add(
      'admin-updates',
      'Thông báo phiên bản mới',
      'Chỉ công bố sau khi đã kiểm tra bản phát hành trên nền tảng tương ứng.',
      system,
      '/admin/app-updates',
    );
  } else if (type === 'AGENCY') {
    const clients = chapter('clients', 'Khách hàng và gói sử dụng');
    const team = chapter('agency-team', 'Đội ngũ Agency');
    const communication = chapter('agency-communication', 'Trao đổi và hỗ trợ');
    add(
      'agency-clients',
      'Khách hàng Agency phụ trách',
      'Tìm cơ sở, người phụ trách và thông tin chủ khách sạn tại đây.',
      clients,
      '/provider/clients',
      'console:clients',
    );
    add(
      'agency-client-detail',
      'Theo dõi từng cơ sở',
      'Mở khách hàng để xem liên hệ và tình trạng. Dữ liệu chỉ nằm trong phạm vi được giao.',
      clients,
      '/provider/clients',
      'console:clients',
      [],
      sample([
        ['Cơ sở mẫu', 'Khách sạn mẫu'],
        ['Chủ khách sạn', 'Thông tin liên hệ'],
        ['Phụ trách', 'Thành viên Agency'],
      ]),
    );
    add(
      'agency-plans',
      'Xem gói và cụm tính năng',
      'So sánh combo có sẵn hoặc chọn các cụm phù hợp nhu cầu khách hàng.',
      clients,
      '/provider/subscriptions',
      'console:subscription-catalog',
    );
    add(
      'agency-select-plan',
      'Chọn gói cho khách hàng',
      'Tổng giá lấy từ bảng giá; lựa chọn có hiệu lực ngay. QR thanh toán do Admin tổng quản lý.',
      clients,
      '/provider/subscriptions',
      'console:subscription-catalog',
      ['admin.client.update'],
      sample([
        ['Combo', 'Giá combo có sẵn'],
        ['Thêm cụm', 'Cộng theo bảng giá'],
        ['Áp dụng', 'Có hiệu lực ngay'],
      ]),
    );
    add(
      'agency-team',
      'Đội ngũ trong tổ chức',
      'Xem thành viên và vai trò của Agency. Mỗi tài khoản chỉ thuộc một Agency.',
      team,
      '/provider/team',
      'console:agency-team',
    );
    if (context.agencyCanManageMembers) {
      add(
        'agency-create-account',
        'Tạo tài khoản ngay trong Agency',
        'Nhập thông tin đăng nhập ban đầu và vai trò. Tài khoản được tạo trong tổ chức này.',
        team,
        '/provider/team',
        'console:agency-create',
        [],
        sample(
          [
            ['Thông tin', 'Tên và email đăng nhập'],
            ['Đăng nhập', 'Mật khẩu ban đầu'],
            ['Vai trò', 'Tư vấn hoặc CSKH'],
          ],
          'Ví dụ hướng dẫn; chưa tạo tài khoản.',
        ),
      );
    }
    add(
      'agency-permissions',
      'Vai trò là quyền ban đầu',
      'Tư vấn và CSKH có bộ quyền khởi đầu; có thể chỉnh quyền riêng từng tài khoản.',
      team,
      '/provider/permissions',
      undefined,
      ['admin.access.read', 'admin.permission.read'],
    );
    add(
      'agency-chat',
      'Trao đổi trong Agency',
      'Đọc tin nhắn của đội ngũ và theo dõi trao đổi đang diễn ra.',
      communication,
      '/provider/conversation',
      'console:agency-chat',
    );
    add(
      'agency-mention',
      'Nhắc người bằng ký tự @',
      'Gõ @ và chọn thành viên. Enter gửi tin; Shift+Enter xuống dòng.',
      communication,
      '/provider/conversation',
      'console:agency-composer',
      ['admin.communication.send'],
      sample(
        [
          ['Soạn tin mẫu', '@Thành viên vui lòng kiểm tra giúp'],
          ['Gửi', 'Enter'],
          ['Xuống dòng', 'Shift+Enter'],
        ],
        'Ví dụ hướng dẫn; không gửi tin nhắn.',
      ),
    );
    add(
      'agency-attachment',
      'Đính kèm ngay trong thanh soạn',
      'Dùng biểu tượng tệp để gửi ảnh hoặc tài liệu cùng nội dung trao đổi.',
      communication,
      '/provider/conversation',
      'console:agency-composer',
      ['admin.communication.send'],
    );
    add(
      'agency-support',
      'Gửi ticket khi cần hỗ trợ',
      'Trao đổi với StayFlow trong cùng ticket để giữ đầy đủ nội dung và tệp liên quan.',
      communication,
      '/provider/tickets',
    );
  } else if (type === 'OWNER' || context.manager) {
    const overview = chapter('hotel-overview', 'Theo dõi khách sạn');
    const management = chapter('hotel-management', 'Vận hành và quản trị');
    const help = chapter('hotel-services', 'Gói và hỗ trợ');
    add(
      'owner-dashboard',
      'Tổng quan khách sạn',
      'Bắt đầu bằng tình hình vận hành và các mục cần xử lý hôm nay.',
      overview,
      '/hotel/dashboard',
    );
    if (type === 'OWNER')
      add(
        'owner-workspace',
        'Chọn đúng cơ sở trước khi làm việc',
        'Dữ liệu và quyền được tách theo cơ sở đang chọn.',
        overview,
        '/hotel/dashboard',
        'console:hotel',
      );
    add(
      'owner-bookings',
      'Đặt phòng là kế hoạch đón khách',
      'Theo dõi lịch đến, phòng đã xếp và trạng thái đặt phòng.',
      overview,
      '/hotel/bookings',
    );
    add(
      'owner-stays',
      'Lưu trú là khách đang ở thực tế',
      'Chọn phòng để xem khách, dịch vụ, tài khoản và các thao tác lưu trú.',
      overview,
      '/hotel/reservations',
      'console:stay-workspace',
    );
    add(
      'owner-finance',
      'Thu chi và công nợ',
      'Theo dõi ca tiền, giao dịch và các khoản chưa tất toán theo quyền được cấp.',
      management,
      '/hotel/finance',
    );
    add(
      'owner-reports',
      'Báo cáo và kiểm tra cuối ngày',
      'Chọn đúng kỳ báo cáo và cơ sở trước khi đọc hoặc xuất dữ liệu.',
      management,
      '/hotel/reports',
    );
    add(
      'owner-team',
      'Tài khoản nhân viên và quyền',
      'Quản lý đội ngũ, vai trò và quyền thao tác trong cơ sở.',
      management,
      '/owner/members',
    );
    const settings = navigation.find((item) => item.path === '/owner/settings' || item.path === '/hotel/settings');
    if (settings)
      add(
        'owner-settings',
        'Cấu hình nghiệp vụ khách sạn',
        'Xem chính sách hiện tại trước khi thay đổi để tránh ảnh hưởng vận hành.',
        management,
        settings.path,
      );
    add(
      'owner-plans',
      'Gói và phạm vi sử dụng',
      'Chọn combo hoặc cụm tính năng. Hạn mức phòng và nhân viên tính tổng trên các cơ sở trong gói.',
      help,
      '/owner/subscriptions',
      'console:subscription-tabs',
    );
    add(
      'owner-support',
      'Trao đổi hỗ trợ theo cơ sở',
      'Mở ticket để xem lịch sử và gửi thông tin cần hỗ trợ.',
      help,
      '/owner/tickets',
    );
  } else {
    const start = chapter('reception-workspace', 'Làm quen ca trực');
    const receive = chapter('reception-arrival', 'Đón khách');
    const stay = chapter('reception-stay', 'Trong thời gian lưu trú');
    const checkout = chapter('reception-checkout', 'Trả phòng');
    const arrival = ['booking.stay.check_in', 'property.room.read', 'property.room_status.read'];
    const departure = ['booking.stay.check_out'];
    const first = navigation.find((item) => item.path === '/hotel/reservations') ?? navigation[0];
    if (first)
      add(
        'reception-workspace',
        'Không gian làm việc của ca trực',
        'Điều hướng ở bên trái; nội dung của mục đang chọn ở giữa màn hình.',
        start,
        first.path,
      );
    add(
      'reception-today',
      'Nhận diện phòng cần chú ý',
      'Dùng trạng thái để phân biệt phòng sẵn sàng, đang có khách và sắp trả.',
      start,
      '/hotel/reservations',
      'console:stay-status',
    );
    add(
      'reception-booking-stay',
      'Đặt phòng khác với lưu trú',
      'Đặt phòng là kế hoạch đến; Lưu trú quản lý khách đã nhận phòng thực tế.',
      start,
      '/hotel/bookings',
    );
    add(
      'reception-find',
      'Tìm đúng phòng hoặc lượt lưu trú',
      'Tìm theo phòng, tên khách hoặc mã lưu trú; kiểm tra kết quả trước khi mở.',
      receive,
      '/hotel/reservations',
      'console:stay-workspace',
    );
    add(
      'reception-receive',
      'Bắt đầu nhận khách',
      'Mở Nhận khách khi khách đến. Hướng dẫn này chỉ minh họa, không tạo lưu trú.',
      receive,
      '/hotel/reservations',
      'console:stay-receive',
      arrival,
    );
    add(
      'reception-room',
      'Chọn phòng và thời gian',
      'Chọn phòng sẵn sàng, loại lưu trú và giờ trả phòng phù hợp.',
      receive,
      '/hotel/reservations',
      'console:stay-receive',
      arrival,
      sample(
        [
          ['Phòng mẫu', '309 · Sẵn sàng'],
          ['Loại lưu trú', 'Theo ngày'],
          ['Trả phòng', '12:00 ngày dự kiến'],
        ],
        'Ví dụ hướng dẫn; không giữ phòng.',
      ),
    );
    add(
      'reception-guests',
      'Xếp khách vào đúng phòng',
      'Chọn nhóm khai báo hoặc nhập thông tin theo luồng nhận khách; kiểm tra người đại diện.',
      receive,
      '/hotel/reservations',
      'console:stay-receive',
      [...arrival, 'guest.checkin_group.read'],
      sample(
        [
          ['Nhóm mẫu', '2 khách chưa nhận phòng'],
          ['Đại diện', 'Khách mẫu'],
          ['Phòng', '309'],
        ],
        'Ví dụ hướng dẫn; không ghi dữ liệu khách.',
      ),
    );
    add(
      'reception-confirm',
      'Rà lại trước khi xác nhận',
      'Kiểm tra phòng, khách và thời gian. Chỉ thao tác xác nhận thực tế mới tạo lưu trú.',
      receive,
      '/hotel/reservations',
      'console:stay-receive',
      arrival,
      sample([
        ['Phòng', '309'],
        ['Khách', '2 người'],
        ['Thời gian', 'Đúng nhu cầu khách'],
      ]),
    );
    add(
      'reception-qr',
      'Bàn giao QR sau nhận phòng',
      'Sau khi nhận phòng thành công, mở hoặc in QR để khách sử dụng dịch vụ lưu trú.',
      receive,
      '/hotel/reservations',
      'console:stay-receive',
      [...arrival, 'reservation.qr.generate'],
      sample(
        [
          ['QR khách', 'Xuất hiện sau khi nhận phòng'],
          ['Bàn giao', 'Cho khách xem hoặc in QR'],
        ],
        'QR thật chỉ hiển thị trong kết quả nhận phòng.',
      ),
    );
    add(
      'reception-stay-detail',
      'Xem chi tiết lưu trú',
      'Mở phòng đang có khách để xem thời gian, người lưu trú và trạng thái.',
      stay,
      '/hotel/reservations',
      'console:stay-workspace',
      [],
      sample([
        ['Phòng mẫu', '309 · Đang ở'],
        ['Thông tin', 'Khách và thời gian lưu trú'],
      ]),
    );
    add(
      'reception-service',
      'Theo dõi dịch vụ của khách',
      'Trong chi tiết lưu trú, mở Dịch vụ để xem yêu cầu và trạng thái xử lý.',
      stay,
      '/hotel/reservations',
      'console:stay-workspace',
      ['inventory.service_order.read'],
      sample([
        ['Dịch vụ mẫu', 'Giặt là'],
        ['Trạng thái', 'Theo kết quả hệ thống'],
      ]),
    );
    add(
      'reception-folio',
      'Tài khoản ghi nhận các khoản tiền',
      'Mở Tài khoản để xem tiền phòng, dịch vụ, phụ thu và các lần thanh toán.',
      stay,
      '/hotel/reservations',
      'console:stay-workspace',
      ['billing.folio.read'],
      sample([
        ['Tiền phòng', 'Theo giá lưu trú'],
        ['Dịch vụ và phụ thu', 'Theo các khoản đã ghi'],
        ['Đã thanh toán', 'Theo phiếu thu thực tế'],
      ]),
    );
    add(
      'reception-inspection',
      'Yêu cầu buồng phòng kiểm tra',
      'Khi khách yêu cầu hoặc lễ tân bắt đầu trả phòng, việc kiểm phòng tự giao cho buồng phòng.',
      checkout,
      '/hotel/reservations',
      'console:stay-workspace',
      departure,
      sample(
        [
          ['Bước 1', 'Khách hoặc lễ tân bắt đầu trả phòng'],
          ['Bước 2', 'Buồng phòng nhận và kiểm tra'],
        ],
        'Ví dụ hướng dẫn; không tạo nhiệm vụ kiểm phòng.',
      ),
    );
    add(
      'reception-result',
      'Kết quả kiểm phòng tự cập nhật',
      'Chờ tại bước Kiểm phòng để đọc tin nhắn, xem ảnh hoặc video buồng phòng gửi về.',
      checkout,
      '/hotel/reservations',
      'console:stay-workspace',
      departure,
      sample([
        ['Kết quả mẫu', 'Phát hiện giường bị hỏng'],
        ['Minh chứng', 'Ảnh hoặc video nếu có'],
        ['Người quyết định phí', 'Lễ tân'],
      ]),
    );
    add(
      'reception-extras',
      'Lễ tân quyết định phí phát sinh',
      'Xem kết quả rồi chọn có phí hoặc không có phí. Nhập nội dung, số lượng và đơn giá nếu cần.',
      checkout,
      '/hotel/reservations',
      'console:stay-workspace',
      [...departure, 'billing.folio.adjust'],
      sample(
        [
          ['Nội dung mẫu', 'Bồi thường vật dụng'],
          ['Số lượng', '1'],
          ['Đơn giá', 'Lễ tân nhập theo quyết định'],
        ],
        'Ví dụ hướng dẫn; không ghi phí.',
      ),
    );
    add(
      'reception-bill',
      'Tổng hợp bill và nhận thanh toán',
      'Kiểm tra tổng tiền và số còn phải thu, in bill nếu cần. Chỉ hoàn tất sau khi thanh toán và nhận lại chìa khóa.',
      checkout,
      '/hotel/reservations',
      'console:stay-workspace',
      [...departure, 'billing.folio.read', 'billing.payment.create'],
      sample([
        ['Bill', 'Tổng hợp các khoản đã ghi'],
        ['Thanh toán', 'Ghi nhận đúng số tiền'],
        ['Hoàn tất', 'Đã xử lý số dư và nhận chìa khóa'],
      ]),
    );
  }
  add(
    'help',
    'Xem lại bất cứ lúc nào',
    'Mở Tài khoản hoặc Cài đặt → Xem hướng dẫn nhanh. Chọn chương cần xem hoặc tiếp tục phần đang dở.',
    steps.at(-1)?.chapter ?? chapter('help', 'Trợ giúp'),
  );
  return steps.map((step) =>
    step.id === 'console:reception-find' ? { ...step, targetSelector: 'input[aria-label]' } : step,
  );
}
