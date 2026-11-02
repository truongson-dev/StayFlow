import type { DocSection } from '../document';
import type { UserGuideContent } from './types';

/* Nguồn: StayFlow_HDSD.docx, tách theo từng sản phẩm.
   Viết từ phía người dùng: mỗi mục là một việc cần làm (mục đích → các bước → kết quả → tình huống thường gặp).
   Các mục dùng chung (đăng nhập nhân viên, ca, thời hạn xử lý, hỗ trợ) được lặp lại ở mỗi sản phẩm
   để người dùng không phải nhảy giữa các trang. */

const staffLogin = (app: string): DocSection => ({
  id: 'dang-nhap',
  title: 'Đăng nhập',
  blocks: [
    {
      kind: 'p',
      text: 'Mỗi nhân viên đăng nhập bằng tài khoản riêng. Ngoài email và mật khẩu, bạn cần nhập thêm mã xác minh gồm 6 chữ số được gửi về email.',
    },
    {
      kind: 'steps',
      items: [
        `Mở ${app} và chọn đăng nhập dành cho “Nhân viên”.`,
        'Nhập email và mật khẩu của tài khoản đang hoạt động tại đúng cơ sở của bạn.',
        'Mở email, lấy mã xác minh gồm 6 chữ số rồi nhập vào StayFlow.',
        'Nếu StayFlow yêu cầu chọn ca, chọn thời lượng ca phù hợp rồi xác nhận.',
        'Kiểm tra tên cơ sở và tài khoản trước khi bắt đầu làm việc.',
      ],
    },
    {
      kind: 'p',
      text: 'Kết quả: bạn vào màn hình làm việc. Nhân viên vận hành có thể phải chọn ca trước khi vào; quản lý hiện không phải chọn ca.',
    },
    { kind: 'subheading', text: 'Khi không nhận được mã xác minh' },
    {
      kind: 'p',
      text: 'Xem hộp thư rác và kiểm tra lại email đăng nhập. Chờ hết thời gian chờ rồi yêu cầu gửi mã mới, và chỉ dùng mã mới nhất. Không đưa mã xác minh cho người khác.',
    },
  ],
});

const forgotPassword: DocSection = {
  id: 'quen-mat-khau',
  title: 'Quên mật khẩu',
  blocks: [
    {
      kind: 'p',
      text: 'Nếu quên mật khẩu, đừng thử đoán nhiều lần liên tiếp. Hãy dùng “Quên mật khẩu” để nhận mã xác minh qua email và đặt mật khẩu mới.',
    },
    {
      kind: 'steps',
      items: [
        'Tại màn hình đăng nhập, chọn “Quên mật khẩu”.',
        'Nhập email của tài khoản và yêu cầu gửi mã xác minh.',
        'Nhập mã xác minh nhận được trong email.',
        'Tạo mật khẩu mới và nhập lại một lần nữa để xác nhận.',
        'Đăng nhập lại bằng mật khẩu mới.',
      ],
    },
  ],
};

const shiftStart = [
  {
    kind: 'p',
    text: 'Ca làm việc cho đồng nghiệp và lễ tân biết bạn đang có mặt và sẵn sàng nhận việc. Nhân viên vận hành chọn ca 4 giờ, 8 giờ hoặc 12 giờ ngay sau khi nhập mã xác minh.',
  },
  {
    kind: 'steps',
    items: [
      'Sau khi nhập mã xác minh, chọn thời lượng ca phù hợp.',
      'Kiểm tra giờ bắt đầu và giờ dự kiến kết thúc ca.',
      'Bấm xác nhận để vào màn hình làm việc.',
    ],
  },
  { kind: 'p', text: 'Kết quả: bạn vào màn hình làm việc với ca đang mở.' },
  { kind: 'subheading', text: 'Khi mở lại StayFlow giữa ca' },
  { kind: 'p', text: 'Nếu ca vẫn còn, chọn tiếp tục ca hiện tại, đừng tạo ca mới.' },
  {
    kind: 'callout',
    tone: 'warning',
    title: 'Quan trọng',
    text: 'Mở lại ứng dụng không làm ca dài thêm. Khi ca đã hết, bạn sẽ không làm được những việc cần có ca đang mở.',
  },
] satisfies DocSection['blocks'];

const shiftEndWarning = {
  kind: 'callout',
  tone: 'warning',
  title: 'Quan trọng',
  text: 'Trước khi kết thúc ca, hãy xem lại các việc bạn đang phụ trách. StayFlow hiện không tự chuyển những việc này cho người khác khi bạn kết thúc ca.',
} satisfies DocSection['blocks'][number];

const notifications: DocSection['blocks'] = [
  { kind: 'p', text: 'Hộp thư thông báo giúp bạn không bỏ lỡ việc cần làm. Bạn có thể nhận thông báo khi:' },
  {
    kind: 'ul',
    items: [
      'Có việc mới.',
      'Có việc cần nhắc.',
      'Một việc chưa có ai nhận được chuyển về lễ tân để giao.',
      'Bạn được giao một việc.',
      'Có tin nhắn mới trong kênh.',
    ],
  },
  {
    kind: 'p',
    text: 'Chỉ thông báo bạn bấm mở mới được tính là đã đọc; mở hộp thư thôi thì chưa. Muốn xóa hết số thông báo chưa đọc, hãy dùng “Đọc tất cả” (nếu có).',
  },
  { kind: 'p', text: 'Khi bấm vào một thông báo, hãy kiểm tra bạn đang dùng đúng tài khoản trước khi làm tiếp.' },
  { kind: 'subheading', text: 'Bật hoặc tắt âm thanh' },
];

const slaConfig: DocSection = {
  id: 'cau-hinh-sla',
  title: 'Đặt thời gian nhắc việc và chuyển việc về lễ tân',
  blocks: [
    { kind: 'p', text: 'Cơ sở có thể tự đặt thời hạn xử lý cho công việc, gồm hai mốc:' },
    {
      kind: 'ul',
      items: [
        'Thời gian nhắc: sau bao lâu thì StayFlow nhắc nhân viên về việc đó.',
        'Thời gian chuyển về lễ tân: sau bao lâu mà việc vẫn chưa có ai nhận thì được chuyển về lễ tân, để lễ tân giao cho nhân viên phù hợp.',
      ],
    },
    { kind: 'p', text: 'Chỉ người hiểu rõ cách vận hành của cơ sở mới nên thay đổi phần này.' },
    {
      kind: 'steps',
      items: [
        'Mở Cài đặt → Cấu hình khách sạn → Cấu hình nghiệp vụ (tài khoản cần có quyền).',
        'Mở phần thời hạn xử lý công việc.',
        'Nhập thời gian nhắc và thời gian chuyển về lễ tân.',
        'Nếu StayFlow yêu cầu xác minh, lấy mã xác minh trong email và nhập vào.',
        'Lưu lại, rồi xem lại các giá trị đang được áp dụng.',
      ],
    },
    { kind: 'subheading', text: 'Khi nhập thời gian' },
    {
      kind: 'ul',
      items: [
        'Thời gian nhắc phải lớn hơn 0 và nhỏ hơn thời gian chuyển về lễ tân; nếu không, bạn cần nhập lại.',
        'Nếu cơ sở chưa lưu cài đặt riêng, StayFlow dùng giá trị mặc định hiện tại.',
        'Tắt nhắc việc không tắt việc chuyển về lễ tân. Trước khi lưu, hãy xác định rõ bạn đang chỉnh phần nhắc hay phần chuyển.',
      ],
    },
  ],
};

const supportTicketSteps = (openStep: string): DocSection['blocks'] => [
  {
    kind: 'p',
    text: 'Nếu đã làm theo hướng dẫn mà vẫn chưa xử lý được, hãy gửi yêu cầu hỗ trợ ngay trên StayFlow. Yêu cầu sẽ đến DiiD hoặc đơn vị phụ trách cơ sở của bạn để theo dõi và trả lời.',
  },
  {
    kind: 'steps',
    items: [
      openStep,
      'Chọn nhóm vấn đề phù hợp.',
      'Mô tả rõ bạn đang làm gì, ở màn hình nào và gặp chuyện gì.',
      'Đính kèm ảnh chụp màn hình nếu cần. Nhớ che mật khẩu, mã xác minh và thông tin không cần thiết.',
      'Gửi yêu cầu và ghi lại mã yêu cầu để tiện trao đổi sau này.',
    ],
  },
  { kind: 'p', text: 'Thông tin càng rõ, bạn càng ít bị hỏi lại. Nên ghi kèm:' },
  {
    kind: 'ul',
    items: [
      'Tên cơ sở.',
      'Tài khoản hoặc vai trò bạn đang dùng.',
      'Thời điểm xảy ra lỗi.',
      'Số phòng hoặc mã công việc liên quan.',
      'Các bước bạn vừa làm và kết quả thực tế.',
      'Ảnh chụp lỗi.',
    ],
  },
];

const roomStatusTable = {
  kind: 'table',
  head: ['Trạng thái', 'Ý nghĩa'],
  rows: [
    ['Sẵn sàng', 'Phòng có thể tiếp tục đón khách theo quy trình của cơ sở.'],
    ['Đang sử dụng', 'Phòng đang có khách hoặc đang được sử dụng.'],
    ['Cần dọn', 'Phòng cần được dọn trước khi chuyển về “Sẵn sàng”.'],
    ['Bảo trì', 'Phòng đang bảo trì hoặc tạm ngừng sử dụng.'],
  ],
} satisfies DocSection['blocks'][number];

export const userGuideVi: UserGuideContent = {
  hub: {
    meta: {
      eyebrow: 'Trung tâm trợ giúp',
      title: 'Hướng dẫn sử dụng StayFlow',
      description:
        'StayFlow giúp khách sạn của bạn theo dõi phòng, ghi nhận khách lưu trú, đưa mã QR cho khách, nhận yêu cầu dịch vụ và giao việc giữa lễ tân với nhân viên. Tùy công việc, bạn sẽ dùng trang quản trị trên web, tiện ích lễ tân trên máy tính quầy hoặc ứng dụng nhân viên trên điện thoại Android. Khách thì dùng trang dịch vụ, mở bằng cách quét mã QR.',
    },
    intro:
      'Bạn không cần đọc hết tài liệu này. Hãy bắt đầu từ việc bạn đang cần làm, rồi mở thêm các phần liên quan khi cần.',
    rolesTitle: 'Bạn đang cần làm gì?',
    roles: {
      head: ['Bạn là', 'Thường dùng', 'Nên xem trước'],
      rows: [
        [
          'Chủ cơ sở / Quản lý',
          'Trang quản trị, Ứng dụng nhân viên',
          'Đăng nhập, nhân viên, phân quyền, phòng, cài đặt, hỗ trợ',
        ],
        [
          'Lễ tân',
          'Tiện ích lễ tân, Ứng dụng nhân viên',
          'Ca làm việc, nhận khách, mã QR, giao việc, kết nối phần mềm quản lý khách sạn',
        ],
        [
          'Nhân viên buồng phòng / vận hành',
          'Ứng dụng nhân viên',
          'Ca làm việc, nhận việc, nhắn tin, ảnh bằng chứng, hoàn thành việc',
        ],
        ['Khách lưu trú', 'Trang dịch vụ cho khách', 'Quét mã QR, gửi yêu cầu, theo dõi và nhắn tin'],
        ['Đơn vị quản lý nhiều cơ sở', 'Trang quản trị', 'Quản lý khách hàng, cơ sở và yêu cầu hỗ trợ'],
      ],
    },
    note: {
      kind: 'callout',
      tone: 'note',
      title: 'Lưu ý',
      text: 'Màn hình và nút bạn thấy tùy vào vai trò, quyền được cấp và phiên bản StayFlow tại cơ sở. Nếu hướng dẫn nói đến một chức năng mà bạn không thấy, hãy kiểm tra quyền của tài khoản trước khi nghĩ là StayFlow bị lỗi.',
    },
    topicsTitle: 'Bạn đang dùng công cụ nào?',
    glossaryTitle: 'Từ ngữ thường gặp',
    glossary: [
      {
        term: 'Lượt lưu trú',
        desc: 'Thông tin khách ở phòng nào, từ lúc nào đến lúc nào. Lễ tân tạo lượt lưu trú khi khách nhận phòng.',
      },
      {
        term: 'Mã QR của khách',
        desc: 'Mã lễ tân đưa cho khách theo từng lượt lưu trú. Khách quét mã để mở trang dịch vụ trên điện thoại, không cần cài ứng dụng.',
      },
      {
        term: 'Ca làm việc',
        desc: 'Khoảng thời gian 4, 8 hoặc 12 giờ nhân viên chọn sau khi đăng nhập, cho biết ai đang có mặt và sẵn sàng nhận việc.',
      },
      {
        term: 'Giao việc',
        desc: 'Lễ tân giao một việc cho nhân viên phù hợp, ví dụ khi việc chờ quá lâu mà chưa có ai nhận.',
      },
      {
        term: 'Thời hạn xử lý',
        desc: 'Hai mốc thời gian cơ sở tự đặt: khi nào StayFlow nhắc nhân viên, và khi nào việc chưa có ai nhận được chuyển về lễ tân để giao.',
      },
      {
        term: 'Trạng thái phòng',
        desc: 'Tình trạng hiện tại của phòng: Sẵn sàng, Đang sử dụng, Cần dọn hoặc Bảo trì.',
      },
      {
        term: 'Bộ đàm',
        desc: 'Chức năng trên ứng dụng nhân viên: nhấn giữ nút micro để nói với cả nhóm trong cùng kênh, giống bộ đàm cầm tay.',
      },
      {
        term: 'Mã xác minh',
        desc: 'Mã gồm 6 chữ số StayFlow gửi qua email khi bạn đăng nhập, đặt lại mật khẩu hoặc thay đổi quyền và cài đặt.',
      },
      {
        term: 'Yêu cầu hỗ trợ',
        desc: 'Yêu cầu bạn gửi ngay trên StayFlow khi gặp sự cố, để DiiD hoặc đơn vị phụ trách theo dõi và trả lời.',
      },
      {
        term: 'Phần mềm quản lý khách sạn (PMS)',
        desc: 'Phần mềm cơ sở đang dùng, ví dụ KiotViet hoặc KhachSanSo. Tiện ích lễ tân có thể kết nối để lấy phòng và trạng thái phòng tự động.',
      },
      {
        term: 'Vai trò',
        desc: 'Chức vụ của tài khoản, ví dụ lễ tân hay buồng phòng, quyết định bạn thấy và làm được gì. Từng quyền cụ thể vẫn có thể được cấp hoặc thu hồi riêng.',
      },
      {
        term: 'Cơ sở',
        desc: 'Khách sạn hoặc nơi lưu trú bạn làm việc hay quản lý. Nếu quản lý nhiều cơ sở, bạn chuyển qua lại giữa các cơ sở trên trang quản trị.',
      },
    ],
  },
  ui: {
    tocHeading: 'Trong bài này',
    tocMobileHeading: 'Mục lục bài viết',
    tocAria: 'Mục lục bài hướng dẫn',
    anchorLabel: 'Liên kết tới mục',
    topicNavAria: 'Các công cụ StayFlow',
    hubLabel: 'Tổng quan',
    audienceLabel: 'Dành cho',
    openTopic: 'Xem hướng dẫn',
    nextTopic: 'Hướng dẫn tiếp theo',
  },
  topics: {
    console: {
      label: 'Trang quản trị',
      audience: 'Chủ cơ sở, đơn vị quản lý nhiều cơ sở và tài khoản quản trị',
      summary: 'Trang web dành cho chủ cơ sở để quản lý phòng, nhân viên, quyền và yêu cầu hỗ trợ.',
      meta: {
        eyebrow: 'Trang quản trị · Trên web',
        title: 'Hướng dẫn dùng trang quản trị',
        description:
          'Trang quản trị là trang web StayFlow dành cho chủ cơ sở. Bài này hướng dẫn đăng nhập, chọn cơ sở, quản lý nhân viên và quyền, quản lý phòng và gửi yêu cầu hỗ trợ.',
      },
      sections: [
        {
          id: 'dang-nhap',
          title: 'Đăng nhập dành cho chủ cơ sở',
          blocks: [
            {
              kind: 'p',
              text: 'Chủ cơ sở đăng nhập trang quản trị bằng tài khoản mà DiiD hoặc đơn vị quản trị đã tạo cho bạn.',
            },
            {
              kind: 'steps',
              items: [
                'Mở trang đăng nhập StayFlow dành cho “Chủ cơ sở”.',
                'Nhập email và mật khẩu.',
                'Bấm “Đăng nhập”. Nếu dùng máy riêng và không muốn đăng nhập lại mỗi lần, bật “Ghi nhớ đăng nhập” (nếu có).',
                'Kiểm tra đúng cơ sở đang làm việc trước khi sửa bất cứ thông tin nào.',
              ],
            },
            { kind: 'p', text: 'Kết quả: tùy quyền của tài khoản, bạn sẽ thấy các mục như:' },
            {
              kind: 'ul',
              items: ['Phòng', 'Thành viên', 'Cấu hình khách sạn', 'Ticket hỗ trợ (nơi gửi yêu cầu hỗ trợ)'],
            },
          ],
        },
        forgotPassword,
        {
          id: 'dang-xuat',
          title: 'Đăng xuất',
          blocks: [
            {
              kind: 'p',
              text: 'Nếu dùng máy chung hoặc máy tại quầy, hãy bấm đăng xuất khi xong việc. Chỉ đóng cửa sổ chưa chắc đã đăng xuất.',
            },
          ],
        },
        {
          id: 'chon-co-so',
          title: 'Chọn đúng cơ sở trước khi làm việc',
          blocks: [
            {
              kind: 'p',
              text: 'Nếu quản lý nhiều cơ sở, bạn có thể chuyển qua lại giữa các cơ sở mình được phép quản lý. Mọi thứ bạn xem và sửa đều thuộc về cơ sở đang chọn:',
            },
            { kind: 'ul', items: ['Danh sách phòng.', 'Nhân viên.', 'Cài đặt.', 'Yêu cầu hỗ trợ.'] },
            {
              kind: 'callout',
              tone: 'tip',
              title: 'Mẹo',
              text: 'Hãy tập thói quen xem tên cơ sở ở đầu màn hình trước khi tạo phòng, sửa nhân viên hoặc thay đổi cài đặt, nhất là ngay sau khi chuyển cơ sở.',
            },
          ],
        },
        {
          id: 'thanh-vien',
          title: 'Xem và quản lý nhân viên',
          blocks: [
            {
              kind: 'p',
              text: 'Mục “Thành viên” giúp bạn xem danh sách nhân viên, tìm người cần tìm, mở hồ sơ và sửa thông tin. Tùy quyền, một số việc này cũng làm được trên ứng dụng nhân viên (điện thoại Android).',
            },
            {
              kind: 'steps',
              items: [
                'Mở mục “Thành viên”.',
                'Tìm nhân viên rồi mở hồ sơ của người đó.',
                'Sửa thông tin cần thiết như tên, email hoặc số điện thoại (nếu bạn có quyền).',
                'Lưu lại, rồi mở lại hồ sơ để kiểm tra.',
              ],
            },
            { kind: 'subheading', text: 'Khi nhân viên tạm nghỉ' },
            {
              kind: 'p',
              text: 'Dùng chức năng vô hiệu hóa tài khoản. Khi bạn kích hoạt lại, nhân viên cần đăng nhập lại.',
            },
            { kind: 'subheading', text: 'Khi nhân viên không đăng nhập được' },
            {
              kind: 'p',
              text: 'Kiểm tra tài khoản còn hoạt động, đúng cơ sở, đúng email và quyền truy cập chưa bị thu hồi.',
            },
          ],
        },
        {
          id: 'phan-quyen',
          title: 'Cấp hoặc thu hồi quyền',
          blocks: [
            {
              kind: 'p',
              text: 'Mỗi nhân viên có một vai trò, ví dụ lễ tân hoặc buồng phòng. Vai trò quyết định nhân viên thấy và làm được gì, nhưng không tự kèm mọi quyền liên quan: từng quyền cụ thể vẫn được cấp hoặc thu hồi riêng.',
            },
            {
              kind: 'steps',
              items: [
                'Mở hồ sơ nhân viên và vào phần quyền.',
                'Chọn quyền cần cấp hoặc thu hồi.',
                'Nếu StayFlow yêu cầu xác minh, lấy mã xác minh trong email và nhập vào.',
                'Lưu thay đổi.',
              ],
            },
            {
              kind: 'p',
              text: 'Kết quả: quyền của nhân viên được thay đổi. Nếu màn hình của họ chưa hiện đúng, nhờ họ tải lại trang hoặc đăng nhập lại.',
            },
            { kind: 'subheading', text: 'Khi vừa thu hồi quyền mà nút vẫn còn' },
            {
              kind: 'p',
              text: 'Nhờ nhân viên tải lại trang rồi thử lại. Dù nút còn hiện trên màn hình cũ, nhân viên cũng không dùng được quyền đã bị thu hồi.',
            },
          ],
        },
        {
          id: 'phong',
          title: 'Xem và cập nhật phòng',
          blocks: [
            {
              kind: 'p',
              text: 'Bạn quản lý danh sách phòng của cơ sở trong mục “Phòng”. Hãy đặt mã phòng thống nhất với cách cơ sở đang gọi tên phòng.',
            },
            {
              kind: 'steps',
              items: [
                'Mở mục “Phòng”.',
                'Chọn phòng cần xem, hoặc chọn tạo phòng mới (nếu có chức năng này).',
                'Nhập hoặc sửa mã phòng, tên, tầng, loại phòng và trạng thái theo danh mục đang có.',
                'Lưu lại và kiểm tra trong danh sách phòng.',
              ],
            },
            { kind: 'subheading', text: 'Khi cơ sở dùng phần mềm quản lý khách sạn (PMS)' },
            { kind: 'p', text: 'Mã và tên phòng cần đủ rõ để phần mềm đó và StayFlow nhận ra đúng cùng một phòng.' },
            { kind: 'subheading', text: 'Khi không thấy nơi thêm tầng, loại phòng hoặc trạng thái' },
            {
              kind: 'p',
              text: 'Các danh mục này tùy vào cách StayFlow được thiết lập cho cơ sở của bạn. Hãy liên hệ DiiD, đừng tự tạo dữ liệu thay thế.',
            },
          ],
        },
        {
          id: 'trang-thai-phong',
          title: 'Các trạng thái phòng',
          blocks: [
            { kind: 'p', text: 'StayFlow dùng bốn trạng thái để cho biết tình hình từng phòng:' },
            roomStatusTable,
          ],
        },
        {
          id: 'ho-tro',
          title: 'Gửi yêu cầu hỗ trợ',
          blocks: supportTicketSteps('Mở mục “Ticket hỗ trợ” (nơi gửi yêu cầu hỗ trợ) trên trang quản trị.'),
        },
      ],
    },
    extension: {
      label: 'Tiện ích lễ tân',
      audience: 'Lễ tân và nhân viên vận hành tại quầy',
      summary:
        'Công cụ cài trên trình duyệt Chrome ở máy tính quầy, giúp lễ tân nhận khách, đưa mã QR, giao việc cho nhân viên và kết nối với phần mềm quản lý khách sạn đang dùng.',
      meta: {
        eyebrow: 'Tiện ích lễ tân · Trên máy tính quầy',
        title: 'Hướng dẫn dùng tiện ích lễ tân',
        description:
          'Tiện ích lễ tân được cài trên trình duyệt Chrome ở máy tính quầy. Bài này hướng dẫn đăng nhập và ca làm việc, nhận khách và đưa mã QR, giao việc cho nhân viên, thông báo, thời hạn xử lý và kết nối phần mềm quản lý khách sạn (PMS).',
      },
      sections: [
        staffLogin('tiện ích lễ tân'),
        forgotPassword,
        {
          id: 'ca-lam-viec',
          title: 'Bắt đầu và kết thúc ca',
          blocks: [
            ...shiftStart,
            { kind: 'subheading', text: 'Khi kết thúc ca' },
            { kind: 'p', text: 'Trên tiện ích lễ tân, bấm “Đăng xuất” khi đang trong ca cũng là kết thúc ca. Vì vậy:' },
            {
              kind: 'ul',
              items: [
                'Sau khi đăng xuất, ca đó không dùng được nữa; muốn làm tiếp, bạn cần đăng nhập lại.',
                'Nếu chỉ muốn chuyển sang màn hình khác, đừng bấm “Đăng xuất”.',
                'Nếu dùng máy chung tại quầy, hãy đăng xuất khi xong việc. Chỉ đóng cửa sổ chưa chắc đã đăng xuất.',
              ],
            },
            shiftEndWarning,
          ],
        },
        {
          id: 'luu-tru',
          title: 'Nhận khách: tạo lượt lưu trú',
          blocks: [
            {
              kind: 'p',
              text: 'Khi khách nhận phòng, bạn ghi lại khách ở phòng nào, từ lúc nào đến lúc nào. Hãy làm bước này trước khi đưa mã QR, vì mã QR của khách chỉ dùng được trong đúng thời gian lưu trú này.',
            },
            {
              kind: 'steps',
              items: [
                'Mở mục “Lưu trú” trên tiện ích lễ tân.',
                'Chọn phòng của khách.',
                'Nhập giờ nhận phòng và giờ trả phòng theo thông tin thực tế.',
                'Kiểm tra lại phòng và thời gian.',
                'Bấm xác nhận để tạo lượt lưu trú.',
              ],
            },
            { kind: 'p', text: 'Kết quả: lượt lưu trú được tạo và bạn có thể đưa mã QR cho khách.' },
            { kind: 'subheading', text: 'Khi tạo trước cho khách sắp đến' },
            {
              kind: 'p',
              text: 'Hai lượt lưu trú của cùng một phòng không được trùng giờ. Nếu phòng đã có lượt khác trong khoảng giờ đó, bạn cần chọn lại giờ. Hai lượt vẫn có thể nối tiếp nhau nếu lượt trước kết thúc đúng lúc lượt sau bắt đầu.',
            },
            { kind: 'subheading', text: 'Khi khách đổi giờ trả phòng' },
            {
              kind: 'p',
              text: 'Mở lượt lưu trú hiện tại và sửa giờ trả phòng. Giờ mới cần hợp lệ và không trùng với lượt lưu trú khác của phòng; nếu không, bạn cần chọn lại giờ.',
            },
          ],
        },
        {
          id: 'ma-qr',
          title: 'Đưa mã QR cho khách',
          blocks: [
            {
              kind: 'p',
              text: 'Sau khi tạo lượt lưu trú, bạn đưa mã QR cho khách. Khách quét mã là mở được trang dịch vụ trên điện thoại để gọi dọn phòng, xin thêm đồ hay báo sự cố trong thời gian lưu trú, không cần cài ứng dụng.',
            },
            {
              kind: 'steps',
              items: [
                'Mở lượt lưu trú của khách trong mục “Lưu trú”.',
                'Chọn phần mã QR.',
                'Kiểm tra đúng phòng và thời gian mã dùng được.',
                'Cho khách quét ngay trên màn hình, hoặc in hay tải mã QR khi cần.',
                'Nhờ khách quét thử ngay để chắc chắn mã dùng được trước khi rời quầy.',
              ],
            },
            { kind: 'p', text: 'Kết quả: khách mở được trang dịch vụ trên điện thoại của mình.' },
            {
              kind: 'callout',
              tone: 'warning',
              title: 'Quan trọng',
              text: 'Mỗi mã QR chỉ dành cho khách của đúng lượt lưu trú đó. Không đăng mã công khai hoặc gửi cho người không liên quan.',
            },
            { kind: 'subheading', text: 'Khi khách làm mất mã hoặc mã bị lộ' },
            {
              kind: 'p',
              text: 'Cấp lại mã QR từ lượt lưu trú rồi đưa mã mới cho khách. Mã cũ có thể không còn dùng được để mở trang dịch vụ.',
            },
            { kind: 'subheading', text: 'Khi khách quét không được' },
            {
              kind: 'ul',
              items: [
                'Hiện mã QR đủ lớn và không che mất phần viền trắng quanh mã.',
                'Tăng độ sáng màn hình khi khách quét trực tiếp.',
                'Nếu đang xem bản thu nhỏ, mở bản PDF hoặc phóng to mã rồi thử lại.',
                'Kiểm tra đã đến thời gian mã dùng được và mã chưa hết hạn.',
                'Nếu mã đã được cấp lại, dùng mã mới nhất.',
              ],
            },
          ],
        },
        {
          id: 'dieu-phoi',
          title: 'Giao việc cho nhân viên',
          blocks: [
            {
              kind: 'p',
              text: 'Ngoài yêu cầu do khách gửi, lễ tân có thể tự tạo việc để giao cho nhân viên, ví dụ kiểm tra thiết bị, bổ sung vật dụng hoặc xử lý một vấn đề phát hiện tại phòng. Bạn làm việc này trong mục “Điều phối” (nơi giao việc) trên tiện ích lễ tân.',
            },
            {
              kind: 'steps',
              items: [
                'Mở mục “Điều phối”.',
                'Chọn tạo nhiệm vụ nội bộ.',
                'Chọn nhóm công việc, nhập nội dung và chọn phòng (nếu cần).',
                'Đính kèm ảnh hoặc video nếu giúp nhân viên hiểu rõ tình huống hơn.',
                'Bấm gửi.',
              ],
            },
            { kind: 'p', text: 'Kết quả: việc mới hiện trong danh sách chờ nhận để nhân viên nhận làm.' },
            { kind: 'subheading', text: 'Khi ảnh hoặc video chưa tải lên được' },
            {
              kind: 'p',
              text: 'Nếu việc đã được tạo nhưng tệp đính kèm bị lỗi, hãy tải lại tệp ngay trên việc đó. Đừng tạo việc mới chỉ để gửi lại ảnh, vì sẽ thành hai việc giống nhau.',
            },
            { kind: 'subheading', text: 'Khi việc chờ lâu mà chưa ai nhận' },
            {
              kind: 'p',
              text: 'Nếu một việc chờ quá thời gian cho phép mà chưa có ai nhận, việc đó được chuyển về lễ tân. Khi đó, người có quyền chọn một nhân viên phù hợp để giao. Bạn chỉ chọn được những nhân viên có ca, vai trò và quyền phù hợp vào lúc giao việc.',
            },
          ],
        },
        {
          id: 'thong-bao',
          title: 'Thông báo và âm thanh',
          blocks: [
            ...notifications,
            {
              kind: 'p',
              text: 'Trên tiện ích lễ tân, bạn có thể bật hoặc tắt âm thanh thông báo trong Cài đặt (nếu có). Tắt âm thanh không xóa thông báo trong hộp thư.',
            },
          ],
        },
        slaConfig,
        {
          id: 'pms',
          title: 'Kết nối phần mềm quản lý khách sạn',
          blocks: [
            {
              kind: 'p',
              text: 'Nếu cơ sở đang dùng một phần mềm quản lý khách sạn được StayFlow hỗ trợ, ví dụ KiotViet hoặc KhachSanSo (tùy cách triển khai), tiện ích lễ tân có thể kết nối với phần mềm đó để:',
            },
            {
              kind: 'ul',
              items: [
                'Lấy thông tin ban đầu từ phần mềm đó vào StayFlow.',
                'Cập nhật trạng thái phòng theo phần mềm đó.',
              ],
            },
            {
              kind: 'callout',
              tone: 'warning',
              title: 'Quan trọng',
              text: 'Trước khi kết nối, hãy đăng nhập đúng tài khoản trên phần mềm quản lý khách sạn, mở đúng cơ sở và cấp cho tiện ích lễ tân các quyền cần thiết. Không thiết lập lần đầu bằng tài khoản dùng thử nếu đó không phải dữ liệu của cơ sở bạn.',
            },
            { kind: 'subheading', text: 'Thiết lập lần đầu' },
            {
              kind: 'p',
              text: 'Bước này đưa thông tin khách sạn, loại phòng và phòng từ phần mềm quản lý khách sạn vào StayFlow.',
            },
            {
              kind: 'steps',
              items: [
                'Trên tiện ích lễ tân, mở mục “Đồng bộ PMS”, chọn thẻ “Thiết lập lần đầu” và chọn phần mềm bạn đang dùng.',
                'Kiểm tra bạn đã đăng nhập phần mềm đó và tiện ích lễ tân có các quyền truy cập cần thiết.',
                'Bắt đầu thiết lập lần đầu.',
                'Xem số mục được tạo mới, được cập nhật hoặc giữ nguyên.',
                'Mở thử vài phòng trên StayFlow để chắc chắn tên, mã và tầng được nhận đúng.',
              ],
            },
            { kind: 'subheading', text: 'Khi thiết lập bị lỗi giữa chừng' },
            {
              kind: 'p',
              text: 'Thiết lập gồm nhiều bước nhỏ. Nếu một bước phía sau bị lỗi, đừng cho rằng mọi dữ liệu đã đưa vào trước đó đều bị hủy.',
            },
            { kind: 'subheading', text: 'Cập nhật trạng thái phòng tự động' },
            {
              kind: 'p',
              text: 'Khi thẻ “Trạng thái phòng” trong mục “Đồng bộ PMS” đang chạy, trạng thái phòng thay đổi trên phần mềm quản lý khách sạn có thể được cập nhật sang StayFlow như sau:',
            },
            {
              kind: 'table',
              head: ['Trên phần mềm quản lý khách sạn', 'Trên StayFlow'],
              rows: [
                ['ready', 'Sẵn sàng'],
                ['in-house', 'Đang sử dụng'],
                ['preparing', 'Cần dọn'],
                ['deactivated / Bảo trì', 'Bảo trì'],
              ],
            },
            {
              kind: 'p',
              text: 'Chỉ những phòng đang hoạt động và khớp đúng ở hai bên mới được cập nhật. Nếu hai bên không nhận ra là cùng một phòng, trạng thái của phòng đó có thể không đổi.',
            },
            { kind: 'subheading', text: 'Khi hai bên hiển thị khác nhau' },
            {
              kind: 'ul',
              items: [
                'Kiểm tra thẻ “Trạng thái phòng” trong mục “Đồng bộ PMS” còn đang chạy.',
                'Kiểm tra bạn vẫn đang đăng nhập phần mềm quản lý khách sạn và tiện ích lễ tân vẫn có quyền truy cập.',
                'So lại mã và tên phòng ở hai bên.',
                'Làm mới StayFlow rồi xem lại.',
                'Nếu chỉ một phòng bị sai, ghi lại số phòng, trạng thái ở hai bên và thời điểm xảy ra.',
                'Nếu nhiều phòng cùng sai, đừng sửa tay hàng loạt. Hãy gửi yêu cầu hỗ trợ, vì sửa tay khiến dữ liệu hai bên càng khó đối chiếu.',
              ],
            },
          ],
        },
        {
          id: 'ho-tro',
          title: 'Gửi yêu cầu hỗ trợ',
          blocks: supportTicketSteps('Mở Cài đặt → Yêu cầu hỗ trợ trên tiện ích lễ tân.'),
        },
      ],
    },
    mobile: {
      label: 'Ứng dụng nhân viên',
      audience: 'Nhân viên buồng phòng, vận hành, lễ tân và quản lý',
      summary:
        'Ứng dụng trên điện thoại Android giúp nhân viên nhận và hoàn thành việc, nhắn tin, xem thông báo và dùng bộ đàm.',
      meta: {
        eyebrow: 'Ứng dụng nhân viên · Trên điện thoại Android',
        title: 'Hướng dẫn dùng ứng dụng nhân viên',
        description:
          'Ứng dụng nhân viên là ứng dụng StayFlow trên điện thoại Android. Bài này hướng dẫn đăng nhập và ca làm việc, nhận việc, nhắn tin, gửi ảnh bằng chứng và hoàn thành việc, thông báo và bộ đàm.',
      },
      sections: [
        staffLogin('ứng dụng nhân viên'),
        forgotPassword,
        {
          id: 'ca-lam-viec',
          title: 'Bắt đầu và kết thúc ca',
          blocks: [
            ...shiftStart,
            { kind: 'subheading', text: 'Khi kết thúc ca' },
            { kind: 'p', text: 'Khi hết ca, vào Cài đặt và chọn “Kết thúc ca”.' },
            {
              kind: 'p',
              text: 'Nếu bạn đăng xuất khi đang trong ca, ca có thể kết thúc theo và không dùng tiếp được nữa. Nếu chỉ muốn chuyển màn hình, đừng bấm “Đăng xuất”.',
            },
            shiftEndWarning,
          ],
        },
        {
          id: 'nhan-viec',
          title: 'Nhận việc',
          blocks: [
            {
              kind: 'p',
              text: 'Khi đang trong ca, bạn xem các việc phù hợp với vai trò và quyền của mình rồi nhận việc để làm. Khi đã nhận, bạn là người duy nhất phụ trách việc đó.',
            },
            {
              kind: 'steps',
              items: [
                'Mở mục “Công việc”.',
                'Chọn danh sách “Chờ nhận”.',
                'Mở việc cần làm, đọc kỹ nội dung, phòng và tệp đính kèm.',
                'Bấm nhận việc.',
              ],
            },
            { kind: 'p', text: 'Kết quả: việc chuyển sang danh sách đang làm của bạn.' },
            { kind: 'subheading', text: 'Khi không nhận được việc' },
            {
              kind: 'ul',
              items: [
                'Kiểm tra ca làm việc của bạn còn hiệu lực.',
                'Kiểm tra bạn có đúng vai trò và quyền.',
                'Có thể việc đã có người khác nhận.',
                'Có thể việc đã được chuyển về lễ tân để lễ tân tự giao cho nhân viên phù hợp.',
              ],
            },
          ],
        },
        {
          id: 'trao-doi',
          title: 'Nhắn tin với khách trong công việc',
          blocks: [
            {
              kind: 'p',
              text: 'Với yêu cầu của khách, người phụ trách có thể nhắn tin trực tiếp với khách trong phần “Trao đổi”. Chỉ những người được phép trong việc đó mới đọc và gửi được tin nhắn.',
            },
            {
              kind: 'p',
              text: 'Khi việc đã hoàn thành hoặc bị hủy, cuộc trò chuyện chỉ còn xem được, không gửi thêm tin nhắn.',
            },
          ],
        },
        {
          id: 'hoan-thanh',
          title: 'Gửi ảnh bằng chứng và hoàn thành việc',
          blocks: [
            {
              kind: 'p',
              text: 'Khi làm xong, bạn báo hoàn thành ngay trên ứng dụng. Nếu cơ sở yêu cầu, hãy gửi kèm ảnh hoặc video bằng chứng đúng với kết quả thực tế, ví dụ ảnh phòng sau khi dọn hoặc ảnh thiết bị đã được xử lý.',
            },
            {
              kind: 'steps',
              items: [
                'Mở việc bạn đang phụ trách.',
                'Xem lại nội dung và chắc chắn việc đã làm xong.',
                'Thêm ảnh hoặc video bằng chứng (nếu cần).',
                'Chờ tệp tải lên xong.',
                'Bấm hoàn thành việc.',
              ],
            },
            {
              kind: 'callout',
              tone: 'warning',
              title: 'Quan trọng',
              text: 'Hoàn thành việc dọn phòng không tự chuyển phòng sang “Sẵn sàng”. Đổi trạng thái phòng là một bước riêng, theo quy trình của cơ sở hoặc theo phần mềm quản lý khách sạn (PMS) mà cơ sở đang dùng.',
            },
            { kind: 'subheading', text: 'Khi không bấm hoàn thành được' },
            {
              kind: 'ul',
              items: [
                'Kiểm tra bạn đang là người phụ trách việc đó.',
                'Kiểm tra ca làm việc của bạn còn hiệu lực.',
                'Chờ ảnh hoặc video bằng chứng (nếu có) tải lên xong.',
              ],
            },
          ],
        },
        {
          id: 'thong-bao',
          title: 'Thông báo và âm thanh',
          blocks: [
            ...notifications,
            {
              kind: 'p',
              text: 'Trên điện thoại Android, âm thanh còn tùy vào cài đặt thông báo của máy. Tắt âm thanh không xóa thông báo trong hộp thư.',
            },
          ],
        },
        {
          id: 'bo-dam',
          title: 'Dùng bộ đàm',
          blocks: [
            {
              kind: 'p',
              text: 'Bộ đàm giúp bạn nói nhanh với cả nhóm trong cùng kênh: nhấn giữ để nói, giống bộ đàm cầm tay. Đây không phải cuộc gọi thoại thông thường. Bạn cần tài khoản có quyền phù hợp và một kênh nội bộ đã được mở.',
            },
            {
              kind: 'steps',
              items: [
                'Mở kênh nội bộ có bộ đàm.',
                'Cho phép dùng micro khi điện thoại hỏi.',
                'Kết nối vào bộ đàm.',
                'Nhấn giữ nút micro khi nói, thả ra khi nói xong.',
                'Xem danh sách người tham gia để biết ai đang ở cùng kênh.',
              ],
            },
            { kind: 'subheading', text: 'Khi không nghe hoặc nói được' },
            {
              kind: 'ul',
              items: [
                'Kiểm tra ứng dụng đã được phép dùng micro.',
                'Kiểm tra bạn và đồng nghiệp đang ở cùng một kênh.',
                'Kiểm tra kết nối của bộ đàm và mạng.',
                'Nếu kết nối bị gián đoạn, rời kênh rồi vào lại.',
              ],
            },
          ],
        },
        slaConfig,
        {
          id: 'ho-tro',
          title: 'Gửi yêu cầu hỗ trợ',
          blocks: supportTicketSteps('Mở Cài đặt → Yêu cầu hỗ trợ trên ứng dụng nhân viên.'),
        },
      ],
    },
    guest: {
      label: 'Khách lưu trú',
      audience: 'Khách đang lưu trú đã được cơ sở đưa mã QR',
      summary:
        'Trang dịch vụ khách mở bằng cách quét mã QR, không cần cài gì, để gửi yêu cầu, theo dõi và nhắn tin với nhân viên.',
      meta: {
        eyebrow: 'Trang dịch vụ cho khách',
        title: 'Hướng dẫn dành cho khách lưu trú',
        description: 'Cách quét mã QR để mở trang dịch vụ, gửi yêu cầu, theo dõi và nhắn tin với nhân viên khách sạn.',
      },
      sections: [
        {
          id: 'quet-qr',
          title: 'Quét mã QR để bắt đầu',
          blocks: [
            {
              kind: 'p',
              text: 'Bạn không cần tạo tài khoản hay cài ứng dụng. Chỉ cần quét mã QR mà khách sạn đưa cho bạn là mở được trang dịch vụ ngay trên điện thoại.',
            },
            {
              kind: 'steps',
              items: [
                'Mở camera trên điện thoại, cho phép dùng camera nếu được hỏi.',
                'Đưa mã QR vào khung hình.',
                'Mở đường dẫn StayFlow hiện trên màn hình.',
                'Kiểm tra đúng khách sạn và phòng của bạn trước khi gửi yêu cầu.',
              ],
            },
            { kind: 'subheading', text: 'Khi tải lại trang' },
            {
              kind: 'p',
              text: 'Trang dịch vụ không ghi nhớ đăng nhập như tài khoản nhân viên. Nếu tải lại trang, đôi khi bạn cần quét lại mã QR để dùng tiếp.',
            },
          ],
        },
        {
          id: 'gui-yeu-cau',
          title: 'Gửi yêu cầu dịch vụ',
          blocks: [
            { kind: 'p', text: 'Bạn chọn loại dịch vụ, ghi điều bạn cần và gửi thẳng đến bộ phận phụ trách.' },
            {
              kind: 'steps',
              items: [
                'Mở mục “Dịch vụ”.',
                'Chọn nhóm yêu cầu phù hợp.',
                'Ghi nội dung ngắn gọn, đủ để nhân viên hiểu cần làm gì.',
                'Đính kèm ảnh hoặc video nếu màn hình cho phép và thật sự cần.',
                'Bấm gửi.',
              ],
            },
            { kind: 'p', text: 'Kết quả: bạn theo dõi yêu cầu vừa gửi trong mục “Yêu cầu”.' },
            {
              kind: 'callout',
              tone: 'tip',
              title: 'Mẹo',
              text: '“Phòng 204 cần thêm 2 khăn tắm” rõ hơn nhiều so với “Cần hỗ trợ”. Nội dung rõ ràng giúp nhân viên xử lý nhanh và ít phải hỏi lại.',
            },
          ],
        },
        {
          id: 'theo-doi',
          title: 'Theo dõi, nhắn tin và hủy yêu cầu',
          blocks: [
            { kind: 'p', text: 'Trong mục “Yêu cầu”, mở từng yêu cầu để xem đã đến đâu.' },
            { kind: 'subheading', text: 'Khi muốn nhắn tin với nhân viên' },
            {
              kind: 'p',
              text: 'Khi đã có nhân viên nhận yêu cầu, bạn có thể nhắn tin với người phụ trách trong phần “Trao đổi”.',
            },
            { kind: 'subheading', text: 'Khi muốn hủy yêu cầu' },
            {
              kind: 'p',
              text: 'Bạn hủy được khi yêu cầu vẫn đang chờ và chưa có ai nhận (nếu màn hình có nút hủy). Khi đã có người nhận hoặc yêu cầu đã xong, bạn không thể hủy nữa.',
            },
            {
              kind: 'callout',
              tone: 'note',
              title: 'Lưu ý',
              text: 'Bạn chỉ xem được các yêu cầu trong lượt lưu trú của mình. Ảnh bằng chứng nhân viên chụp khi hoàn thành việc là tài liệu nội bộ của khách sạn, không dành cho khách xem.',
            },
          ],
        },
        {
          id: 'khong-vao-duoc',
          title: 'Khi không vào được bằng mã QR',
          blocks: [
            { kind: 'p', text: 'Nếu quét mã mà không vào được, hãy kiểm tra:' },
            {
              kind: 'ul',
              items: [
                'Mã QR đúng là mã khách sạn đưa cho bạn trong lần lưu trú này.',
                'Đã đến thời gian mã dùng được và mã chưa hết hạn.',
                'Mã chưa được thay bằng mã mới. Nếu khách sạn đã đưa mã mới, hãy dùng mã mới nhất.',
                'Thử mở mã QR ở kích thước lớn hơn rồi quét lại.',
              ],
            },
          ],
        },
      ],
    },
    support: {
      label: 'Xử lý sự cố',
      audience: 'Mọi người dùng StayFlow',
      summary: 'Cách tự xử lý nhanh các tình huống thường gặp, và cách gửi yêu cầu hỗ trợ khi cần thêm trợ giúp.',
      meta: {
        eyebrow: 'Hỗ trợ',
        title: 'Xử lý nhanh các tình huống thường gặp',
        description:
          'Những điều nên tự kiểm tra trước khi gửi yêu cầu hỗ trợ, và những thông tin nên gửi kèm để được trả lời nhanh hơn.',
      },
      sections: [
        {
          id: 'khong-nhan-otp',
          title: 'Không nhận được mã xác minh',
          blocks: [
            { kind: 'p', text: 'Mã xác minh gồm 6 chữ số được gửi qua email. Nếu chưa nhận được, hãy:' },
            {
              kind: 'ul',
              items: [
                'Kiểm tra email đăng nhập có đúng không.',
                'Xem trong hộp thư rác.',
                'Kiểm tra kết nối mạng.',
                'Chờ hết thời gian chờ rồi yêu cầu gửi lại, và chỉ dùng mã mới nhất.',
              ],
            },
            { kind: 'p', text: 'Nếu nhập sai nhiều lần, mã xác minh có thể bị khóa và bạn cần làm lại từ đầu.' },
          ],
        },
        {
          id: 'khong-thay-chuc-nang',
          title: 'Đăng nhập được nhưng không thấy chức năng',
          blocks: [
            {
              kind: 'p',
              text: 'Những gì bạn thấy tùy vào cơ sở đang chọn và vai trò của tài khoản (chức vụ quyết định bạn thấy và làm được gì). Hãy kiểm tra:',
            },
            {
              kind: 'ul',
              items: [
                'Bạn đang chọn đúng cơ sở.',
                'Vai trò và quyền của tài khoản.',
                'Nếu quyền vừa được thay đổi, hãy tải lại trang.',
              ],
            },
          ],
        },
        {
          id: 'khong-thay-cong-viec',
          title: 'Nhân viên không thấy việc để nhận',
          blocks: [
            { kind: 'p', text: 'Hãy kiểm tra:' },
            {
              kind: 'ul',
              items: [
                'Nhân viên vẫn đang trong ca làm việc.',
                'Nhân viên thuộc đúng nhóm và vai trò.',
                'Nhân viên có quyền nhận việc.',
                'Việc chưa có người phụ trách.',
              ],
            },
          ],
        },
        {
          id: 'khach-khong-vao-qr',
          title: 'Khách không vào được bằng mã QR',
          blocks: [
            { kind: 'p', text: 'Nếu khách quét mã mà không mở được trang dịch vụ, hãy kiểm tra:' },
            {
              kind: 'ul',
              items: [
                'Mã QR đúng với lượt lưu trú của khách.',
                'Đã đến thời gian mã dùng được và mã chưa hết hạn.',
                'Mã chưa được thay bằng mã mới.',
                'Thử mở mã QR ở kích thước lớn hơn.',
              ],
            },
          ],
        },
        {
          id: 'pms-lech-trang-thai',
          title: 'Phòng đã sạch nhưng StayFlow vẫn báo “Cần dọn”',
          blocks: [
            {
              kind: 'p',
              text: 'Nếu phần mềm quản lý khách sạn (PMS) cơ sở đang dùng đã báo phòng sạch mà StayFlow chưa đổi, hãy kiểm tra:',
            },
            {
              kind: 'ul',
              items: [
                'Thẻ “Trạng thái phòng” trong mục “Đồng bộ PMS” trên tiện ích lễ tân có đang chạy.',
                'Bạn vẫn đang đăng nhập phần mềm quản lý khách sạn.',
                'Phòng đã được khớp đúng giữa phần mềm đó và StayFlow.',
                'Nếu vẫn chưa được, ghi lại số phòng và thời điểm xảy ra.',
              ],
            },
          ],
        },
        {
          id: 'khong-co-am-thanh',
          title: 'Thông báo không có âm thanh',
          blocks: [
            {
              kind: 'p',
              text: 'Kiểm tra cài đặt âm thanh trong StayFlow (trên tiện ích lễ tân hoặc ứng dụng nhân viên) và quyền thông báo của điện thoại Android. Dù tắt âm thanh, thông báo vẫn vào hộp thư bình thường.',
            },
          ],
        },
        {
          id: 'khong-hoan-thanh',
          title: 'Không thể hoàn thành việc',
          blocks: [
            { kind: 'p', text: 'Hãy kiểm tra:' },
            {
              kind: 'ul',
              items: [
                'Bạn đang là người phụ trách việc đó.',
                'Ca làm việc của bạn còn hiệu lực.',
                'Ảnh hoặc video bằng chứng (nếu có) đã tải lên xong.',
              ],
            },
          ],
        },
        {
          id: 'bo-dam',
          title: 'Bộ đàm không nghe hoặc nói được',
          blocks: [
            {
              kind: 'p',
              text: 'Bộ đàm trên ứng dụng nhân viên cho phép nhấn giữ để nói với cả nhóm. Nếu không nghe hoặc nói được, hãy kiểm tra:',
            },
            {
              kind: 'ul',
              items: [
                'Ứng dụng đã được phép dùng micro.',
                'Bạn và đồng nghiệp đang ở cùng một kênh.',
                'Kết nối của bộ đàm và mạng.',
                'Nếu kết nối bị gián đoạn, hãy rời kênh rồi vào lại.',
              ],
            },
          ],
        },
        {
          id: 'them-tro-giup',
          title: 'Khi cần thêm trợ giúp',
          blocks: [
            {
              kind: 'p',
              text: 'Nếu đã làm theo hướng dẫn mà vấn đề vẫn còn, hãy gửi yêu cầu hỗ trợ ngay trên StayFlow:',
            },
            {
              kind: 'ul',
              items: [
                'Trên trang quản trị: mở mục “Ticket hỗ trợ” (nơi gửi yêu cầu hỗ trợ).',
                'Trên tiện ích lễ tân hoặc ứng dụng nhân viên: mở Cài đặt → Yêu cầu hỗ trợ.',
              ],
            },
            { kind: 'p', text: 'Để đội hỗ trợ hiểu tình huống nhanh hơn, nên gửi kèm:' },
            {
              kind: 'ul',
              items: [
                'Tên cơ sở.',
                'Tài khoản hoặc vai trò đang dùng.',
                'Thời điểm xảy ra.',
                'Số phòng hoặc mã công việc liên quan.',
                'Ảnh chụp màn hình, đã che thông tin nhạy cảm.',
              ],
            },
            {
              kind: 'callout',
              tone: 'warning',
              title: 'Quan trọng',
              text: 'Nếu lỗi liên quan đến phần mềm quản lý khách sạn hoặc trạng thái phòng, đừng sửa tay hàng loạt khi chưa được xác nhận. Làm vậy khiến dữ liệu hai bên khó đối chiếu hơn.',
            },
          ],
        },
      ],
    },
  },
};
