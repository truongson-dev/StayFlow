import type { OnboardingStep } from '@di/ui';
import type { OperationTab } from '@/widgets/operations-shell';

export interface ExtensionTourAccess {
  receiveGuests?: boolean;
  readTasks?: boolean;
  assignTasks?: boolean;
  checkoutProgress?: boolean;
  readRooms?: boolean;
}
export interface ExtensionOnboardingStep extends OnboardingStep {
  /** Existing read-only destination; examples never open an operational write flow. */
  destination?: OperationTab | 'notifications' | 'settings';
}

/** Do not validate a saved chapter against an intermediate (off-duty) permission snapshot. */
export function extensionOnboardingReady({
  requiresShift,
  dutyReady,
}: {
  requiresShift: boolean;
  dutyReady: boolean;
}): boolean {
  return !requiresShift || dutyReady;
}
const chapters = {
  prepare: { id: 'prepare', title: 'Bắt đầu ca trực' },
  arrivals: { id: 'arrivals', title: 'Đón khách' },
  work: { id: 'work', title: 'Phối hợp công việc' },
  departure: { id: 'departure', title: 'Theo dõi trả phòng' },
  help: { id: 'help', title: 'Xem lại khi cần' },
} as const;

/** Describes current Extension capabilities only. Financial checkout stays in Console. */
export function extensionOnboardingSteps(
  isStaff: boolean,
  tabs: readonly OperationTab[],
  access: ExtensionTourAccess = {},
): ExtensionOnboardingStep[] {
  const steps: ExtensionOnboardingStep[] = [];
  const add = (
    id: string,
    chapter: keyof typeof chapters,
    title: string,
    description: string,
    targetId: string,
    destination?: ExtensionOnboardingStep['destination'],
    example?: OnboardingStep['example'],
  ) =>
    steps.push({
      id: `extension:${id}`,
      chapter: chapters[chapter],
      title,
      description,
      targetId,
      destination,
      example,
    });
  if (isStaff)
    add(
      'shift',
      'prepare',
      'Bắt đầu từ ca làm việc',
      'Đồng hồ cho biết bạn đang trong ca hay ngoài ca. Mở đồng hồ để bắt đầu hoặc kết thúc ca.',
      'extension:shift',
    );
  add(
    'navigation',
    'prepare',
    'Các khu vực làm việc',
    'Thanh bên chỉ hiện những khu vực tài khoản của bạn được phép sử dụng.',
    'extension:navigation',
  );
  add(
    'resize',
    'prepare',
    'Thêm chỗ cho nội dung',
    'Kéo đường phân cách để đổi độ rộng thanh bên. Thu hẹp để chỉ giữ biểu tượng; rê chuột lên biểu tượng để xem tên.',
    'extension:divider',
  );
  if (isStaff)
    add(
      'notifications',
      'prepare',
      'Đi thẳng tới việc cần xử lý',
      'Thông báo dẫn tới đúng công việc hoặc yêu cầu liên quan. Ngoài ca, thông báo có thể tạm nghỉ.',
      'extension:notifications',
      'notifications',
    );
  if (tabs.includes('reservation')) {
    const rack = access.readRooms ? 'extension:room-list' : 'extension:reservation';
    add(
      'rooms',
      'arrivals',
      'Bắt đầu từ danh sách phòng',
      'Xem trạng thái phòng và thời gian lưu trú. Mở phòng có khách để xem lưu trú, khách và mã QR.',
      rack,
      'reservation',
    );
    if (access.readRooms)
      add(
        'search',
        'arrivals',
        'Tìm đúng phòng trước khi thao tác',
        'Tìm theo phòng, khách hoặc mã lưu trú. Bộ lọc giúp thu hẹp theo tầng và trạng thái được phép xem.',
        'extension:room-search',
        'reservation',
      );
    if (access.receiveGuests) {
      const receive = 'extension:receive';
      add(
        'receive',
        'arrivals',
        'Đón khách tại quầy',
        'Nhận khách là điểm bắt đầu. Nếu khách đã đặt trước, tìm đặt phòng ngay trong luồng này.',
        receive,
        'reservation',
      );
      add(
        'room-selection',
        'arrivals',
        'Chọn phòng và thời gian ở',
        'Trong luồng nhận khách, kiểm tra phòng phù hợp, thời điểm nhận và trả trước khi xếp khách.',
        receive,
        'reservation',
        {
          rows: [
            { label: 'Phòng', value: '204 · Sẵn sàng' },
            { label: 'Thời gian ở', value: '24/10 14:00 → 25/10 12:00' },
          ],
          note: 'Ví dụ minh họa. Hướng dẫn không giữ phòng hoặc tạo lưu trú.',
        },
      );
      add(
        'guests',
        'arrivals',
        'Kiểm tra người lưu trú',
        'Xác định người đại diện và khách cùng phòng. Chỉ những người đã chọn mới được đưa vào lượt ở.',
        receive,
        'reservation',
        {
          rows: [{ label: 'Đại diện', value: 'Demo Guest · 1 người đi cùng' }],
          note: 'Nhận mã khai báo từ Mobile giúp tiếp tục xử lý nhóm khách tại quầy.',
        },
      );
      add(
        'confirm-qr',
        'arrivals',
        'Xác nhận rồi giao QR cho khách',
        'Rà lại phòng, khách và thông tin lưu trú trước khi xác nhận. Sau khi thành công, đưa hoặc in QR dịch vụ cho khách.',
        receive,
        'reservation',
        {
          rows: [{ label: 'Sau khi nhận phòng', value: 'QR riêng của phòng · Có thời hạn sử dụng' }],
          note: 'Ví dụ minh họa. Không phát hành QR thật trong hướng dẫn.',
        },
      );
    }
  }
  if (tabs.includes('dispatch') && access.readTasks) {
    add(
      'work',
      'work',
      'Theo dõi việc đang chờ',
      'Công việc tập hợp yêu cầu và tiến độ xử lý. Mở một việc để đọc nội dung trước khi điều phối.',
      'extension:dispatch',
      'dispatch',
    );
    add(
      'task-detail',
      'work',
      'Đọc yêu cầu và bằng chứng',
      'Chi tiết công việc có nội dung, ảnh/video, người phụ trách và lịch sử. Extension tại quầy chủ yếu để xem và điều phối.',
      'extension:work-list',
      'dispatch',
      {
        rows: [
          { label: 'Công việc', value: 'Kiểm tra phòng 204' },
          { label: 'Kết quả minh họa', value: 'Phát hiện ly bị nứt · Có ảnh đính kèm' },
        ],
        note: 'Mở ảnh/video trong công việc để xem đầy đủ bằng chứng.',
      },
    );
    if (access.assignTasks)
      add(
        'assign',
        'work',
        'Điều phối đúng người',
        'Khi việc cần lễ tân điều phối, chọn người đủ điều kiện. Việc đã được nhận sẽ hiển thị người đang phụ trách.',
        'extension:work-list',
        'dispatch',
      );
  }
  if (tabs.includes('staff'))
    add(
      'staff',
      'work',
      'Biết ai đang trong ca',
      'Danh sách nhân viên giúp xem ai đang làm việc và số công việc đang phụ trách, theo quyền được cấp.',
      'extension:staff',
      'staff',
    );
  if (tabs.includes('dispatch') && access.checkoutProgress) {
    add(
      'checkout',
      'departure',
      'Theo dõi yêu cầu trả phòng',
      'Yêu cầu trả phòng xuất hiện trong Công việc. Mở yêu cầu để xem các mốc đã được hệ thống ghi nhận.',
      'extension:dispatch',
      'dispatch',
    );
    if (access.readTasks)
      add(
        'inspection',
        'departure',
        'Xem kết quả kiểm phòng',
        'Từ tiến trình trả phòng, mở công việc kiểm phòng để đọc ghi chú và xem ảnh/video buồng phòng đã gửi.',
        'extension:work-list',
        'dispatch',
        {
          rows: [
            { label: 'Kiểm phòng', value: 'Buồng phòng gửi hiện trạng và bằng chứng' },
            { label: 'Quyết định phí', value: 'Lễ tân xem kết quả và xử lý trên Console' },
          ],
          note: 'Kết quả kiểm phòng không tự động trở thành khoản thu.',
        },
      );
    add(
      'checkout-console',
      'departure',
      'Quyết toán trên Console',
      'Extension theo dõi tiến trình. Phí phát sinh, bill, thanh toán và hoàn tất trả phòng được xử lý trong Console.',
      'extension:dispatch',
      'dispatch',
      {
        rows: [
          { label: 'Extension', value: 'Xem yêu cầu, công việc và các mốc trả phòng' },
          { label: 'Console', value: 'Quyết định phí → In bill → Thanh toán → Hoàn tất' },
        ],
      },
    );
  }
  add(
    'settings',
    'help',
    'Xem lại từng chặng khi cần',
    'Mở Cài đặt rồi chọn hướng dẫn. Bạn có thể xem lại từ đầu hoặc chọn riêng chặng cần nhớ.',
    'extension:settings',
    'settings',
  );
  return steps;
}
