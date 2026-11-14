import type { OnboardingStep } from '@di/ui';
import { markText } from '../../shared/lib';

/** Tour navigation is deliberately limited to read screens; examples never execute operations. */
export type MobileOnboardingScreen = 'home' | 'tasks' | 'staff' | 'notifications' | 'settings';
export type MobileOnboardingStep = OnboardingStep & { screen: MobileOnboardingScreen };

export function mobileOnboardingSteps({
  management,
  tasks,
  checkIn,
  notifications,
  voice,
  canTalk = false,
  staff = true,
  canClaim = false,
  canComplete = false,
  canAssign = false,
}: {
  management: boolean;
  tasks: boolean;
  checkIn: boolean;
  notifications: boolean;
  voice: boolean;
  canTalk?: boolean;
  staff?: boolean;
  canClaim?: boolean;
  canComplete?: boolean;
  canAssign?: boolean;
}): MobileOnboardingStep[] {
  const prepare = { id: 'prepare', title: markText('Chuẩn bị vào ca') };
  const arrival = { id: 'arrival', title: markText('Đón khách bằng QR') };
  const receive = { id: 'receive', title: markText('Nhận và đọc công việc') };
  const perform = { id: 'perform', title: markText('Kiểm tra và gửi kết quả') };
  const manage = { id: 'manage', title: markText('Theo dõi đội ngũ') };
  const coordinate = { id: 'coordinate', title: markText('Phối hợp và kết ca') };
  return [
    {
      id: 'mobile:workspace',
      targetId: 'mobile:home',
      screen: 'home',
      chapter: prepare,
      title: markText('Kiểm tra cơ sở làm việc'),
      description: markText(
        'Kiểm tra tên cơ sở và tài khoản trước khi xử lý công việc. Trang chủ tập hợp tình hình trong ca.',
      ),
    },
    ...(staff
      ? [
          {
            id: 'mobile:shift',
            targetId: 'mobile:shift-control',
            screen: 'home' as const,
            chapter: prepare,
            title: markText('Ca làm việc của bạn'),
            description: markText(
              'Theo dõi thời gian ca tại đây. Ngoài ca, bắt đầu ca trước khi nhận việc và liên lạc với đội ngũ.',
            ),
          },
        ]
      : []),
    ...(notifications
      ? [
          {
            id: 'mobile:notifications',
            screen: 'notifications' as const,
            chapter: prepare,
            title: markText('Mở việc từ thông báo'),
            description: markText(
              'Chạm thông báo để mở đúng công việc hoặc nội dung liên quan. Mục chưa đọc giúp bạn biết việc mới.',
            ),
          },
        ]
      : []),
    ...(management
      ? [
          {
            id: 'mobile:management',
            targetId: 'mobile:staff-search',
            screen: 'staff' as const,
            chapter: manage,
            title: markText('Đội ngũ trong cơ sở'),
            description: markText('Tìm thành viên theo tên hoặc email. Mở hồ sơ để xem thông tin được cấp quyền.'),
          },
          {
            id: 'mobile:staff-duty',
            targetId: 'mobile:staff-search',
            screen: 'staff' as const,
            chapter: manage,
            title: markText('Kiểm tra người phụ trách'),
            description: markText(
              'Đối chiếu người phụ trách trước khi điều phối. Danh sách tài khoản không có nghĩa mọi người đều đang trong ca.',
            ),
            example: {
              rows: [
                { label: markText('Công việc'), value: markText('Kiểm phòng 102') },
                { label: markText('Người phụ trách'), value: markText('Nhân viên đã nhận việc') },
              ],
            },
          },
        ]
      : []),
    ...(checkIn && !management
      ? [
          {
            id: 'mobile:arrival-qr',
            targetId: 'mobile:tasks',
            screen: 'home' as const,
            chapter: arrival,
            title: markText('Nhận khai báo từ mã QR'),
            description: markText(
              'Khi khách đưa mã khai báo, mở mục quét QR để chuyển thông tin sang ứng dụng lễ tân.',
            ),
            example: { rows: [{ label: markText('Mã QR'), value: markText('Mã khai báo của khách') }] },
          },
          {
            id: 'mobile:arrival-guests',
            targetId: 'mobile:tasks',
            screen: 'home' as const,
            chapter: arrival,
            title: markText('Kiểm tra khách vừa khai báo'),
            description: markText(
              'Kiểm tra thông tin khách trên ứng dụng lễ tân ở máy tính trước khi xác nhận nhận phòng.',
            ),
            example: {
              rows: [
                { label: markText('Khách đại diện'), value: markText('Khách mẫu') },
                { label: markText('Cùng phòng'), value: markText('2 khách') },
              ],
            },
          },
          {
            id: 'mobile:arrival-handoff',
            targetId: 'mobile:tasks',
            screen: 'home' as const,
            chapter: arrival,
            title: markText('Tiếp tục nhận phòng tại quầy'),
            description: markText(
              'Đăng nhập cùng tài khoản trên ứng dụng lễ tân ở máy tính. Mã đã quét được chuyển sang đó để tiếp tục nhận phòng.',
            ),
          },
        ]
      : []),
    ...(tasks
      ? [
          {
            id: 'mobile:tasks-list',
            targetId: 'mobile:task-list',
            screen: 'tasks' as const,
            chapter: receive,
            title: markText('Tìm công việc cần xử lý'),
            description: markText(
              'Chờ nhận là việc có thể nhận; Đang xử lý là việc bạn đang phụ trách. Dùng tìm kiếm để lọc danh sách.',
            ),
          },
          {
            id: 'mobile:task-detail',
            targetId: 'mobile:task-list',
            screen: 'tasks' as const,
            chapter: receive,
            title: markText('Đọc yêu cầu trước khi nhận'),
            description: markText('Mở công việc để kiểm tra phòng, yêu cầu và tệp đính kèm trước khi xử lý.'),
            example: {
              rows: [
                { label: markText('Phòng'), value: '102' },
                { label: markText('Yêu cầu'), value: markText('Kiểm tra đồ dùng trước khi khách trả phòng') },
              ],
            },
          },
          ...(canClaim
            ? [
                {
                  id: 'mobile:task-claim',
                  targetId: 'mobile:task-list',
                  screen: 'tasks' as const,
                  chapter: receive,
                  title: markText('Nhận khi sẵn sàng làm'),
                  description: markText(
                    'Bấm nhận trong công việc khi bạn sẵn sàng thực hiện. Hệ thống ghi nhận người phụ trách; chỉ nhận việc đủ điều kiện.',
                  ),
                },
              ]
            : []),
          ...(management && canAssign
            ? [
                {
                  id: 'mobile:task-assign',
                  targetId: 'mobile:task-list',
                  screen: 'tasks' as const,
                  chapter: receive,
                  title: markText('Phân công đúng người'),
                  description: markText(
                    'Trong chi tiết công việc đủ điều kiện, chọn người phù hợp để phân công. Theo dõi người nhận và trạng thái sau đó.',
                  ),
                },
              ]
            : []),
          {
            id: 'mobile:task-inspect',
            targetId: 'mobile:task-list',
            screen: 'tasks' as const,
            chapter: perform,
            title: markText('Kiểm tra theo yêu cầu'),
            description: markText(
              'Đối chiếu hiện trạng thực tế với yêu cầu. Ghi rõ vấn đề phát hiện để người xử lý tiếp hiểu được tình hình.',
            ),
            example: {
              rows: [
                { label: markText('Yêu cầu'), value: markText('Kiểm phòng 102') },
                { label: markText('Phát hiện'), value: markText('Một ly thủy tinh bị nứt') },
              ],
            },
          },
          ...(canComplete
            ? [
                {
                  id: 'mobile:task-note',
                  targetId: 'mobile:task-list',
                  screen: 'tasks' as const,
                  chapter: perform,
                  title: markText('Ghi kết quả ngắn và rõ'),
                  description: markText(
                    'Trước khi hoàn thành, mô tả điều đã kiểm tra và bất thường. Nhân viên ghi hiện trạng; lễ tân quyết định phí.',
                  ),
                  example: {
                    rows: [
                      { label: markText('Ghi chú'), value: markText('Một ly nứt ở miệng. Đồ dùng còn lại đầy đủ.') },
                    ],
                  },
                },
                {
                  id: 'mobile:task-media',
                  targetId: 'mobile:task-list',
                  screen: 'tasks' as const,
                  chapter: perform,
                  title: markText('Kèm ảnh hoặc video cần thiết'),
                  description: markText(
                    'Chọn ảnh hoặc video từ màn hoàn thành công việc nếu cần. Chụp rõ vị trí và tình trạng; kiểm tra tệp trước khi gửi.',
                  ),
                  example: { rows: [{ label: markText('Ảnh'), value: markText('Toàn cảnh và cận cảnh vị trí hỏng') }] },
                },
                {
                  id: 'mobile:task-complete',
                  targetId: 'mobile:task-list',
                  screen: 'tasks' as const,
                  chapter: perform,
                  title: markText('Gửi kết quả khi đã làm xong'),
                  description: markText(
                    'Rà lại ghi chú và tệp rồi hoàn thành công việc. Lễ tân nhận kết quả kiểm phòng để quyết định khoản phí nếu có.',
                  ),
                },
              ]
            : [
                {
                  id: 'mobile:task-results',
                  targetId: 'mobile:task-list',
                  screen: 'tasks' as const,
                  chapter: perform,
                  title: markText('Theo dõi kết quả đã gửi'),
                  description: markText(
                    'Mở chi tiết công việc để xem trạng thái, ghi chú và bằng chứng theo quyền được cấp. Chỉ xử lý bước tiếp theo sau khi đã xem kết quả.',
                  ),
                },
              ]),
        ]
      : []),
    ...(voice
      ? [
          {
            id: 'mobile:voice',
            screen: 'home' as const,
            chapter: coordinate,
            title: markText('Liên lạc với đúng đội ngũ'),
            description: canTalk
              ? markText('Chạm biểu tượng để chọn kênh. Sau khi đã kết nối trong ca, giữ để nói và thả để nghe.')
              : markText(
                  'Chạm biểu tượng để chọn kênh liên lạc. Quyền xem kênh không đồng nghĩa với quyền phát bộ đàm.',
                ),
          },
        ]
      : []),
    ...(staff
      ? [
          {
            id: 'mobile:shift-end',
            targetId: 'mobile:settings',
            screen: 'settings' as const,
            chapter: coordinate,
            title: markText('Kiểm tra trước khi kết ca'),
            description: markText('Kiểm tra công việc còn giữ và làm theo yêu cầu bàn giao trước khi kết ca.'),
          },
        ]
      : []),
    {
      id: 'mobile:settings',
      screen: 'settings',
      chapter: coordinate,
      title: markText('Xem lại bất cứ lúc nào'),
      description: markText(
        'Trong Cài đặt, mở hướng dẫn để xem toàn bộ hoặc chọn riêng một chặng. Bạn cũng có thể để sau và tiếp tục từ chỗ đang xem.',
      ),
    },
  ];
}
