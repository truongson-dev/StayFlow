import { YOUTUBE_CHANNEL_URL } from '../landing-content/videos';
import type { Content } from './types';

// Nội dung bám theo HUONG_DAN_KIEM_THU_BLACKBOX.md (rà soát 15/09/2026).
// Mỗi tuyên bố tính năng phải đối chiếu được với một mã chức năng trong tài
// liệu đó (AUTH, SHIFT, STAFF, ACCESS, AGENCY, PROPERTY, STAY, GUEST, TASK,
// CHAT, VOICE, NOTI, CONFIG, PMS, SUPPORT). Không mô tả tính năng nằm trong
// mục 20 "Giới hạn hiện tại" của tài liệu.

export const vi: Content = {
  nav: {
    solutions: {
      label: 'Giải pháp',
      items: [
        {
          label: 'Trang dịch vụ cho khách',
          desc: 'Khách quét mã QR để gửi yêu cầu, không cần cài ứng dụng',
          page: 'guide',
          topic: 'guest',
        },
        {
          label: 'Tiện ích lễ tân',
          desc: 'Lễ tân làm việc ngay trên máy tính ở quầy',
          page: 'guide',
          topic: 'extension',
        },
        {
          label: 'Ứng dụng nhân viên',
          desc: 'Buồng phòng nhận việc trên điện thoại Android và iPhone',
          page: 'guide',
          topic: 'mobile',
        },
        {
          label: 'Trang quản trị',
          desc: 'Chủ khách sạn thiết lập và xem tình hình từ xa',
          page: 'guide',
          topic: 'console',
        },
      ],
      featured: {
        title: 'Xem StayFlow chạy thực tế',
        desc: 'Video từng việc của lễ tân, buồng phòng và chủ khách sạn.',
        cta: 'Xem video demo',
        href: '#xem-demo',
      },
    },
    menu: [
      { label: 'Tính năng', href: '#tinh-nang' },
      { label: 'Bảng giá', href: '#bang-gia' },
      { label: 'Video demo', href: '#xem-demo' },
    ],
    support: {
      label: 'Hỗ trợ',
      items: [
        { label: 'Hướng dẫn sử dụng', page: 'guide' },
        { label: 'Xử lý sự cố', page: 'guide', topic: 'support' },
        { label: 'Hỏi đáp', href: '#faq' },
        { label: 'Tải ứng dụng', href: '#ung-dung' },
        { label: 'Liên hệ', href: '#lien-he' },
      ],
    },
    brochure: 'Hồ sơ sản phẩm',
    demo: 'Đặt lịch demo',
    trial: 'Dùng thử miễn phí',
    signIn: 'Đăng nhập',
    signInOwnerLabel: 'Chủ khách sạn',
    signInOwnerDesc: 'Quản lý khách sạn của bạn',
    signInSystemLabel: 'Quản trị nội bộ',
    signInSystemDesc: 'Hệ thống StayFlow',
  },
  hero: {
    eyebrow: 'Phần mềm vận hành cho khách sạn, homestay và căn hộ dịch vụ',

    headline: 'Luồng vận\u00a0hành rõ ràng',
    headlineRotating: { before: 'cho\u00a0', words: ['khách sạn', 'homestay', 'căn hộ dịch vụ'] },

    sub: 'Từ tiếp nhận yêu cầu đến phân công và hoàn thành, StayFlow giúp đội ngũ khách sạn phối hợp công việc trên cùng một hệ thống.',

    ctaPrimary: 'Dùng thử miễn phí',
    ctaSecondary: 'Đặt lịch tư vấn',
    linkExplore: 'Xem cách hoạt động',
    follow: 'Theo dõi StayFlow',

    badges: [
      'Khách quét mã QR, không cần cài ứng dụng',
      'Lễ tân làm việc ngay trên máy tính ở quầy',
      'Buồng phòng nhận việc trên điện thoại Android và iPhone',
      'Chủ khách sạn xem tình hình từ xa',
      'Bộ đàm nội bộ cho nhân viên',
      'Lấy danh sách phòng từ phần mềm quản lý khách sạn',
      'Đổi quyền nhân viên cần mã xác minh',
    ],

    highlightsTitle: 'Yêu cầu được xử lý, mọi việc được theo dõi',
    highlights: [
      {
        title: 'Khách gửi yêu cầu dễ dàng',
        desc: 'Quét QR để gọi dọn phòng, thêm đồ dùng hoặc báo sự cố — không cần cài ứng dụng.',
      },
      {
        title: 'Giao đúng người, đúng ca',
        desc: 'Yêu cầu đến bộ phận đang trực. Lễ tân được báo khi quá thời gian chưa có người nhận.',
      },
      {
        title: 'Hoàn tất có xác nhận',
        desc: 'Nhân viên cập nhật ảnh hoặc video khi làm xong. Khách và lễ tân cùng theo dõi kết quả.',
      },
      {
        title: 'Theo dõi dù ở xa',
        desc: 'Chủ khách sạn nắm tiến độ công việc và tình trạng phòng ngay trên hệ thống.',
      },
    ],

    statTitle: 'Hôm nay ở khách sạn',

    showcasePanel: {
      statRows: [
        {
          label: 'Khách đang ở',
          value: '38',
        },
        {
          label: 'Yêu cầu chờ nhận',
          value: '12',
        },
        {
          label: 'Phòng cần dọn',
          value: '15',
        },
      ],

      recentTitle: 'Việc vừa xong',
      recentViewAll: 'Xem tất cả',

      recentRows: [
        {
          name: 'Nguyễn Thu Hà',
          room: 'P102',
          time: '10:24',
        },
        {
          name: 'Trần Minh Quân',
          room: 'P205',
          time: '10:15',
        },
        {
          name: 'Lê Ngọc Anh',
          room: 'P204',
          time: '09:30',
        },
      ],

      slides: [
        'Lễ tân nhận phòng và đưa mã QR cho khách tại quầy',
        'Lễ tân xem các yêu cầu đang chờ người nhận trên máy tính ở quầy',
        'Khách nhận thiệp chào mừng có mã QR khi nhận phòng',
        'Lễ tân giao việc cho nhân viên khi yêu cầu chưa có ai nhận',
        'Trang dịch vụ cho khách trên điện thoại, mở bằng cách quét mã QR',
        'Ứng dụng nhân viên với các kênh trò chuyện của lễ tân, buồng phòng và kỹ thuật',
        'Trang quản trị StayFlow với số phòng theo từng trạng thái: sẵn sàng, đang có khách, cần dọn, bảo trì',
      ],
    },
  },
  ecosystem: {
    overline: 'Giao đúng người, đúng lúc',
    title: 'Việc đến đúng người, xong đúng hạn',
    desc: 'Yêu cầu được gửi đến đúng bộ phận đang trong ca. Chưa có người nhận thì hệ thống nhắc; quá thời gian đã đặt, lễ tân được báo để điều phối.',
    pointTitles: ['Theo ca làm việc', 'Nhắc việc đúng lúc', 'Dọn phòng sau trả phòng', 'Xác nhận khi hoàn tất'],
    points: [
      'Ca 4, 8 hoặc 12 giờ. Nhân viên chỉ thấy việc khi đang trong ca.',
      'Khách sạn đặt thời gian nhắc và thời điểm báo về lễ tân.',
      'Khách trả phòng là có việc dọn phòng, không cần nhắn riêng.',
      'Nhân viên gửi ảnh hoặc video để xác nhận kết quả.',
    ],
    note: 'Lễ tân chỉ vào cuộc khi cần, không phải đi hỏi từng người.',
    slides: [
      'Quản lý xem lại hoạt động của nhân viên trong ngày',
      'Nhân viên buồng phòng dọn phòng sau khi khách trả để đón khách mới',
      'Bàn làm việc của quản lý với số liệu trong ngày',
    ],
  },
  problems: {
    overline: 'Quản lý yêu cầu tập trung',
    title: 'Mọi yêu cầu của khách về một chỗ',
    desc: 'Khách gửi yêu cầu qua QR, lễ tân tạo việc ngay tại quầy. Mọi yêu cầu nằm trong một danh sách, rõ người phụ trách và tiến độ.',
    pointTitles: ['Gửi yêu cầu', 'QR theo kỳ lưu trú', 'Theo dõi tiến độ', 'Lễ tân tạo việc'],
    points: [
      'Dọn phòng, thêm đồ dùng hoặc báo sự cố, kèm ảnh và video.',
      'Mã QR chỉ sử dụng trong thời gian khách ở.',
      'Khách xem trạng thái và trao đổi ngay trong yêu cầu.',
      'Tạo yêu cầu cho buồng phòng và bảo trì ngay tại quầy.',
    ],
    gallery: {
      label: 'Các bộ phận phối hợp xử lý yêu cầu',
      previous: 'Ảnh trước',
      next: 'Ảnh tiếp theo',
      slides: [
        {
          label: 'Lễ tân',
          alt: 'Khách trao đổi với nhân viên tại quầy lễ tân',
          caption: 'Từ yêu cầu của khách đến phối hợp tại quầy.',
        },
        {
          label: 'Buồng phòng',
          alt: 'Nhân viên vệ sinh hành lang khách sạn',
          caption: 'Buồng phòng tiếp nhận và xử lý yêu cầu trong ca.',
        },
        {
          label: 'Bảo trì',
          alt: 'Nhân viên kiểm tra khu vực kỹ thuật trên trần',
          caption: 'Bộ phận bảo trì phối hợp xử lý sự cố.',
        },
      ],
    },
    note: 'Yêu cầu nào cũng có người phụ trách rõ ràng.',
    caption: 'Mỗi yêu cầu được theo dõi từ lúc khách quét mã QR đến khi nhân viên làm xong và gửi ảnh xác nhận.',
    imageAlt: 'Khách trao đổi với nhân viên lễ tân tại quầy trong khi bộ phận khác đang bận việc',
  },
  solution: {
    title: 'Mọi khâu ở cùng một nơi',
    desc: 'Lễ tân nhận phòng và đưa mã QR cho khách. Khách quét mã để gửi yêu cầu; nhân viên trong ca nhận việc, nhắn tin với khách và gửi ảnh khi làm xong. Khách trả phòng thì phòng chuyển sang cần dọn và có ngay việc dọn phòng. Mọi việc đều được ghi lại ở cùng một nơi.',
    cards: [
      {
        title: 'Có mã QR ngay khi khách nhận phòng',
        desc: 'Lễ tân chọn phòng, giờ nhận và giờ trả, rồi đưa khách mã QR. Mã chỉ dùng được trong thời gian khách ở.',
      },
      {
        title: 'Mọi thông tin ở một nơi',
        desc: 'Phòng, khách đang ở, nhân viên, công việc và thông báo nằm chung một chỗ, tách riêng cho từng cơ sở.',
      },
      {
        title: 'Giao việc theo bộ phận và ca',
        desc: 'Việc chỉ đến với nhân viên đúng bộ phận, đang trong ca và được phép nhận.',
      },
      {
        title: 'Thời hạn rõ ràng',
        desc: 'Chưa ai nhận thì nhân viên được nhắc, để quá lâu thì báo về lễ tân giao người. Khách sạn tự đặt các mốc thời gian.',
      },
      {
        title: 'Xong việc có ảnh xác nhận',
        desc: 'Nhân viên phải gửi ảnh hoặc video trước khi báo xong; khách và lễ tân đều thấy việc đang tới đâu.',
      },
      {
        title: 'Dùng cùng phần mềm đang có',
        desc: 'Tiện ích lễ tân lấy danh sách phòng và tình trạng phòng từ phần mềm quản lý khách sạn (PMS) bạn đang dùng, không phải nhập lại.',
      },
    ],
  },
  modules: {
    overline: 'DÙNG THEO NHU CẦU',
    title: 'Bắt đầu từ nhận phòng và yêu cầu của khách, mở rộng khi đội ngũ lớn lên',
    desc: 'Khách sạn nhỏ có thể bắt đầu chỉ với trang quản trị và tiện ích lễ tân (cài trên trình duyệt Chrome ở máy tính quầy): nhận phòng, đưa mã QR, nhận yêu cầu của khách. Khi có đội buồng phòng, thêm ứng dụng nhân viên trên điện thoại Android hoặc iPhone để nhận việc theo ca, nhắn tin và dùng bộ đàm. Nếu đang dùng phần mềm quản lý khách sạn, bật kết nối để không phải nhập lại danh sách phòng.',
    points: [
      'Bắt đầu từ khâu hay sót nhất: yêu cầu của khách và phòng cần dọn',
      'Thêm ứng dụng nhân viên, bộ đàm và kết nối phần mềm quản lý khi cần',
      'Dữ liệu phòng, khách và công việc vẫn giữ nguyên khi mở rộng',
    ],
    note: 'Khách sạn tự chọn phần dùng trước, không phải đổi cả cách làm ngay từ đầu.',
    imageAlts: [
      'Khách quét mã QR bằng điện thoại tại quầy lễ tân',
      'Nhân viên lễ tân nhận phòng và in thiệp có mã QR cho khách',
      'Lễ tân theo dõi yêu cầu và tình trạng phòng trên màn hình tại sảnh',
      'Lễ tân và quản lý trao đổi công việc trong ca',
    ],
    cards: [
      {
        title: 'Mã QR cho khách',
        desc: 'Lễ tân nhận phòng, tạo và in mã QR. Khách quét mã là mở được trang dịch vụ trên điện thoại, không cần cài gì.',
      },
      {
        title: 'Tiện ích lễ tân',
        desc: 'Cài trên trình duyệt Chrome ở máy tính quầy để nhận phòng, tra mã của khách và giao yêu cầu cho đúng người.',
      },
      {
        title: 'Quản lý phòng',
        desc: 'Tầng, loại phòng và bốn trạng thái: sẵn sàng, đang ở, cần dọn, bảo trì. Khách trả phòng là phòng chuyển sang cần dọn.',
      },
      {
        title: 'Trang quản trị cho chủ khách sạn',
        desc: 'Quản lý phòng, nhân viên, cài đặt khách sạn và gửi yêu cầu hỗ trợ. Chuyển qua lại giữa các cơ sở của cùng một chủ.',
      },
      {
        title: 'Ứng dụng nhân viên',
        desc: 'Nhận việc theo ca, nhắn tin với khách, gửi ảnh khi làm xong và nói qua bộ đàm chỉ bằng một lần nhấn giữ.',
      },
      {
        title: 'Giao việc buồng phòng',
        desc: 'Việc chờ nhận theo bộ phận, nhắc khi sắp hết hạn, tự báo về lễ tân khi quá hạn. Làm xong phải có ảnh xác nhận.',
      },
      {
        title: 'Kết nối phần mềm quản lý khách sạn',
        desc: 'Lấy thông tin khách sạn, loại phòng, phòng và tình trạng phòng tự động từ phần mềm quản lý khách sạn được hỗ trợ.',
      },
      {
        title: 'Quyền hạn an toàn',
        desc: 'Cấp từng quyền cho từng nhân viên, giao quyền có giới hạn. Thao tác quan trọng cần mã xác minh gửi qua email.',
      },
    ],
  },
  process: {
    title: 'Tám bước từ lúc khách đến tới khi trả phòng',
    desc: 'Mỗi bước đều rõ ai làm, và đều được ghi lại.',
    steps: [
      {
        n: '01',
        title: 'Lễ tân nhận phòng cho khách',
        desc: 'Chọn phòng, giờ nhận và giờ trả trên tiện ích lễ tân. Nếu phòng đã có khách khác trong khoảng giờ đó, bạn cần chọn lại giờ.',
      },
      {
        n: '02',
        title: 'Tạo và in mã QR',
        desc: 'Mã QR dùng được từ giờ nhận đến giờ trả phòng. In thành thiệp chào mừng khổ A6 hoặc 80 mm, hoặc lưu thành file PDF.',
      },
      {
        n: '03',
        title: 'Khách quét mã và gửi yêu cầu',
        desc: 'Khách mở trang dịch vụ trên điện thoại, chọn loại dịch vụ, ghi vài dòng và gửi kèm ảnh hoặc video.',
      },
      {
        n: '04',
        title: 'Nhân viên trong ca nhận việc',
        desc: 'Việc hiện trong danh sách chờ của đúng bộ phận. Ai nhận trước thì người đó làm.',
      },
      {
        n: '05',
        title: 'Nhắc việc và báo lễ tân',
        desc: 'Chưa ai nhận thì nhân viên được nhắc, quá hạn thì báo về lễ tân. Lễ tân chọn người phù hợp để giao.',
      },
      {
        n: '06',
        title: 'Khách và nhân viên nhắn tin',
        desc: 'Nhắn tin ngay trong yêu cầu, gửi được ảnh và video. Chỉ khách đang ở phòng đó và người đang làm việc này đọc được.',
      },
      {
        n: '07',
        title: 'Làm xong, gửi ảnh xác nhận',
        desc: 'Nhân viên gửi ảnh hoặc video rồi báo xong. Khách thấy việc đã hoàn thành, lễ tân xem được ảnh xác nhận.',
      },
      {
        n: '08',
        title: 'Trả phòng và dọn phòng',
        desc: 'Khi khách trả phòng, mã QR ngừng hoạt động, phòng chuyển sang cần dọn và có ngay việc dọn phòng.',
      },
    ],
  },
  audience: {
    title: 'Mỗi người một công cụ, cả đội cùng một nhịp',
    desc: 'Công cụ phù hợp cho từng vai trò. Thông tin kết nối trên cùng một hệ thống.',
    photoCredit: 'Ảnh minh họa',
    tabs: [
      {
        key: 'owner',
        label: 'Chủ khách sạn',
        headline: 'Nắm tình hình cơ sở, ngay cả khi không có mặt.',
        summary: 'Theo dõi phòng, đội ngũ và công việc trên cùng một hệ thống.',
        pointTitles: ['Tổng quan phòng', 'Quản lý đội ngũ', 'Nhiều cơ sở, một tài khoản'],
        points: [
          'Theo dõi tầng, loại phòng và tình trạng từng phòng.',
          'Thiết lập tài khoản và quyền cho từng nhân viên.',
          'Quản lý tập trung, dữ liệu từng nơi tách riêng.',
        ],
        photoAlt: 'Người làm việc trên laptop tại không gian tiếp khách.',
        cta: 'Khám phá công cụ quản lý',
      },
      {
        key: 'operator',
        label: 'Quản lý',
        headline: 'Biết đội ngũ đang làm gì, hỗ trợ đúng lúc.',
        summary: 'Theo dõi hoạt động và điều phối công việc ngay trên điện thoại.',
        pointTitles: ['Nắm đội ngũ trong ca', 'Xem lại hoạt động', 'Phân quyền rõ ràng'],
        points: [
          'Biết ai đang trong ca, ai đang bận việc.',
          'Theo dõi lịch sử vào ca, nhận việc và cập nhật phòng.',
          'Cấp quyền cho nhân viên trong phạm vi được giao.',
        ],
        photoAlt: 'Người kiểm tra công việc trên laptop tại hostel.',
        cta: 'Khám phá công cụ điều phối',
      },
      {
        key: 'reception',
        label: 'Lễ tân',
        headline: 'Đón khách chu đáo, điều phối gọn gàng.',
        summary: 'Nhận phòng, cấp mã QR và giao yêu cầu ngay tại quầy lễ tân.',
        pointTitles: ['Nhận phòng thuận tiện', 'Điều phối yêu cầu', 'Cập nhật tình trạng phòng'],
        points: [
          'Tạo và in mã QR theo mẫu thiệp cho khách.',
          'Tạo yêu cầu cho bộ phận, giao người khi việc quá hạn.',
          'Kết nối danh sách phòng từ phần mềm quản lý đang dùng.',
        ],
        photoAlt: 'Nhân viên thao tác trên máy tính bảng tại quầy lễ tân.',
        cta: 'Khám phá tiện ích lễ tân',
      },
      {
        key: 'housekeeping',
        label: 'Nhân viên',
        headline: 'Rõ việc cần làm, phối hợp ngay trong ca.',
        summary: 'Nhận việc, trao đổi và xác nhận hoàn thành trên ứng dụng điện thoại.',
        pointTitles: ['Công việc trong ca', 'Trao đổi cùng khách', 'Kết nối đồng nghiệp'],
        points: [
          'Theo dõi việc chờ nhận, đang làm và đã hoàn thành.',
          'Nhắn tin, gửi ảnh và video ngay trong yêu cầu.',
          'Nhấn giữ bộ đàm để nói với đồng nghiệp.',
        ],
        photoAlt: 'Nhân viên vệ sinh hành lang khách sạn.',
        cta: 'Khám phá ứng dụng nhân viên',
      },
      {
        key: 'guest',
        label: 'Khách lưu trú',
        headline: 'Cần hỗ trợ, gửi ngay từ điện thoại.',
        summary: 'Quét mã QR để sử dụng dịch vụ, không cần cài ứng dụng hay tạo tài khoản.',
        pointTitles: ['Gửi yêu cầu dễ dàng', 'Theo dõi và trao đổi', 'Dành riêng cho lượt ở'],
        points: [
          'Gọi dọn phòng, xin đồ dùng hoặc báo sự cố.',
          'Xem tiến độ và nhắn tin với nhân viên.',
          'Mã QR ngừng hoạt động khi trả phòng.',
        ],
        photoAlt: 'Khách dùng điện thoại trước cửa khách sạn.',
        cta: 'Khám phá trang dịch vụ khách',
      },
    ],
  },
  dashboard: {
    pointTitles: ['Trạng thái phòng', 'Tiến độ yêu cầu', 'Nhân viên trong ca', 'Thông báo công việc'],
    galleryLabels: [
      'Tổng quan phòng',
      'Danh sách phòng',
      'Theo dõi yêu cầu',
      'Đội ngũ trong ca',
      'Thông báo và âm thanh',
    ],
    imageLabels: [
      ['Tổng quan phòng', 'Danh sách phòng', 'Điều phối tại lễ tân'],
      ['Danh sách phòng', 'Tổng quan phòng', 'Ca làm việc trên ứng dụng'],
      ['Điều phối tại lễ tân', 'Tiến độ trên trang khách', 'Trao đổi trong yêu cầu'],
      ['Ca làm việc trên ứng dụng', 'Nhân viên đang phụ trách', 'Danh sách nhân viên'],
      ['Thông báo tại lễ tân', 'Cài đặt âm thanh tiện ích', 'Điều phối tại lễ tân'],
    ],
    previous: 'Ảnh trước',
    next: 'Ảnh tiếp theo',
    overline: 'Biết ngay khi có thay đổi',
    title: 'Nắm toàn bộ vận hành trong một màn hình',
    desc: 'Theo dõi phòng, khách lưu trú và yêu cầu tại một nơi. Nắm tình hình cơ sở ngay cả khi không có mặt.',
    points: [
      'Nắm rõ phòng sẵn sàng, đang ở, cần dọn hoặc bảo trì.',
      'Theo dõi từng bước: chờ nhận, đang làm, chuyển lễ tân và hoàn thành.',
      'Biết ai đang trong ca, ai đang rảnh và ai đang bận.',
      'Ứng dụng nhân viên nhắc bằng âm thanh khi có việc mới hoặc quá hạn.',
    ],
    note: 'Thấy vấn đề trước khi khách phải phàn nàn.',
    imageAlt: 'Trang quản trị StayFlow với tình trạng phòng và danh sách phòng',
  },
  videoDemo: {
    overline: 'Xem thực tế',
    title: 'Xem StayFlow vận hành thực tế',
    desc: 'Chọn tình huống bạn quan tâm và xem cách StayFlow xử lý từng bước.',
    points: [
      'Khách tự khai báo trước khi đến, nhận phòng không chờ đợi',
      'Mỗi yêu cầu của khách đều có người nhận và có thời hạn',
      'Trả phòng xong, phòng sẵn sàng đón khách mới',
      'Chốt ca và kiểm toán cuối ngày với số liệu minh bạch',
    ],
    note: 'Chọn video bên dưới để xem từng bước trên StayFlow.',
    playLabel: 'Phát video',
    listAria: 'Danh sách video',
    guideCta: 'Xem hướng dẫn sử dụng',
    channelCta: 'Xem thêm trên YouTube',
  },
  benefits: {
    title: 'Khách sạn của bạn được gì',
    cards: [
      {
        title: 'Không sót yêu cầu nào',
        desc: 'Mỗi yêu cầu của khách đều có người nhận, có thời hạn và có ảnh xác nhận khi xong.',
      },
      {
        title: 'Khách trả phòng là có việc dọn',
        desc: 'Phòng chuyển sang cần dọn và có ngay việc dọn phòng, không cần ai nhắn.',
      },
      {
        title: 'Các bộ phận phối hợp gọn',
        desc: 'Lễ tân, buồng phòng và quản lý cùng nhìn một chỗ, cần gấp thì gọi nhau qua bộ đàm.',
      },
      {
        title: 'Khách không cần cài ứng dụng',
        desc: 'Quét mã QR là mở được trang dịch vụ trên điện thoại, gửi yêu cầu và nhắn tin với nhân viên.',
      },
      {
        title: 'Quyền hạn rõ ràng',
        desc: 'Cấp từng quyền cho từng nhân viên. Muốn đổi quyền phải nhập mã xác minh, và mỗi lần đổi đều lưu lại quyền cũ lẫn quyền mới.',
      },
      {
        title: 'Dùng cùng phần mềm đang có',
        desc: 'Lấy danh sách phòng và tình trạng phòng từ phần mềm quản lý khách sạn đang dùng, không phải nhập lại.',
      },
    ],
  },
  pricing: {
    loading: 'Đang tải giá…',
    loadFailed: 'Chưa tải được bảng giá.',
    retry: 'Thử lại',
    unavailable: 'Chưa có giá cho kỳ này',

    title: 'Chọn gói phù hợp với cách bạn vận hành',
    desc: 'Quản lý khách sạn, phối hợp đội ngũ và phân tích vận hành.',
    durations: [
      { key: '1m', label: '1 tháng', unit: '/tháng', months: 1 },
      { key: '3m', label: '3 tháng', unit: '/3 tháng', months: 3 },
      { key: '6m', label: '6 tháng', unit: '/6 tháng', months: 6 },
      { key: '1y', label: '1 năm', unit: '/năm', months: 12, badge: 'Tiết kiệm' },
    ],
    maxSavingsHint: 'Đăng ký dài hạn, tiết kiệm đến {percent}%.',
    perMonthEquivalent: 'Tương đương {price}/tháng',
    savingsLabel: 'Tiết kiệm',
    viewDetails: 'Xem đầy đủ tính năng',
    hideDetails: 'Thu gọn',
    ctaLabel: 'Tư vấn gói phù hợp',
    tiers: [
      {
        name: 'Starter',
        code: 'STARTER',
        tagline: 'Quản lý khách sạn trong một hệ thống.',
        limits: {
          rooms: 'Tối đa 20 phòng',
          staff: 'Tối đa 5 tài khoản nhân viên',
          branches: '1 cơ sở',
        },
        highlights: [
          'Quản lý lưu trú tập trung',
          'Quản lý giá phòng và thanh toán',
          'Quản lý từ xa, phân quyền nhân viên',
          'Đồng bộ với PMS được hỗ trợ',
        ],
        moreFeatures: [
          'Quản lý dịch vụ và kho khách sạn',
          'Quản lý thu chi, công nợ và chốt ngày',
          'Xuất hóa đơn điện tử qua MISA',
        ],
      },
      {
        name: 'Professional',
        code: 'PRO',
        tagline: 'Phối hợp công việc giữa lễ tân và các bộ phận.',
        badge: 'Vận hành nội bộ',
        limits: {
          rooms: 'Tối đa 50 phòng',
          staff: 'Tối đa 20 tài khoản nhân viên',
          branches: '1 cơ sở',
        },
        highlights: [
          'Toàn bộ tính năng Starter',
          'Phân công công việc theo bộ phận',
          'Theo dõi người phụ trách và tiến độ',
          'Nhắn tin nội bộ và bộ đàm',
        ],
        moreFeatures: ['Lịch sử công việc và ảnh xác nhận', 'Nhắc quá hạn, chuyển việc cho lễ tân'],
        featured: true,
      },
      {
        name: 'Business',
        code: 'BUSINESS',
        tagline: 'Theo dõi vận hành và phát hiện điểm nghẽn.',
        limits: {
          rooms: 'Tối đa 100 phòng tổng cộng',
          staff: 'Tối đa 50 tài khoản nhân viên',
          branches: 'Tối đa 2 cơ sở',
        },
        highlights: [
          'Toàn bộ tính năng Professional',
          'Chatbot AI tra cứu dữ liệu',
          'Biểu đồ phân tích kinh doanh',
          'Phân tích điểm nghẽn trên sơ đồ BPMN',
          'Báo cáo quản trị và xuất dữ liệu',
        ],
        moreFeatures: [],
        elevated: true,
      },
      {
        name: 'Enterprise',
        code: 'ENTERPRISE',
        tagline: 'Quản lý chuỗi lưu trú với hạn mức theo hợp đồng.',
        customPrice: 'Liên hệ',
        customSuffix: 'báo giá',
        limits: {
          rooms: 'Số phòng theo hợp đồng',
          staff: 'Số nhân viên theo hợp đồng',
          branches: 'Số cơ sở theo hợp đồng',
        },
        highlights: [
          'Toàn bộ tính năng Business',
          'Một tài khoản quản lý nhiều cơ sở',
          'Phân quyền riêng cho từng cơ sở',
          'Hạn mức theo quy mô triển khai',
        ],
        moreFeatures: ['AI, báo cáo và BPMN theo từng cơ sở', 'Thống nhất các kết nối trước triển khai'],
        enterprise: true,
      },
    ],
    note: 'Giá áp dụng cho toàn bộ gói trong kỳ đã chọn. Hạn mức phòng và nhân viên tính chung cho các cơ sở. Enterprise theo hợp đồng.',
    noteSecondary: 'AI và các kết nối cần được cấu hình. Phân tích điểm nghẽn phụ thuộc dữ liệu vận hành.',
    noteScale: 'Có thể chọn riêng tính năng và hạn mức trong Console.',
  },

  social: {
    title: 'Hợp với mọi quy mô',
    desc: 'Homestay vài phòng và chuỗi khách sạn nhiều chi nhánh cần những thứ rất khác nhau. StayFlow gồm trang quản trị, tiện ích lễ tân, ứng dụng nhân viên và trang dịch vụ cho khách, để mỗi nơi dùng đúng phần mình cần.',
    partners: ['Khách sạn độc lập', 'Homestay', 'Căn hộ dịch vụ', 'Chuỗi lưu trú', 'Đối tác triển khai'],
    testimonials: [],
  },
  faq: {
    title: 'Câu hỏi thường gặp',
    items: [
      {
        q: 'Khách có phải cài ứng dụng không?',
        a: 'Không. Khi khách nhận phòng, lễ tân đưa khách mã QR. Khách quét mã là mở được trang dịch vụ trên điện thoại để gửi yêu cầu và nhắn tin với nhân viên. Mã dùng được đến giờ trả phòng.',
      },
      {
        q: 'Khách sạn nhỏ dùng có hợp không?',
        a: 'Có. Gói Starter dành cho cơ sở có tối đa 20 phòng. Chủ khách sạn có thể tự đứng quầy với tiện ích lễ tân, không cần chọn ca. Khi có thêm nhân viên thì cài thêm ứng dụng nhân viên.',
      },
      {
        q: 'Lễ tân có nắm được hết các yêu cầu không?',
        a: 'Có. Lễ tân thấy mọi yêu cầu đang ở bước nào, ai đang làm và việc nào sắp quá hạn. Yêu cầu quá thời gian khách sạn đã đặt mà chưa ai nhận sẽ báo về lễ tân để giao người. Lễ tân cũng tạo, sửa và xóa được yêu cầu cho các bộ phận.',
      },
      {
        q: 'Nhân viên cần thiết bị gì?',
        a: 'Nhân viên và quản lý dùng ứng dụng nhân viên trên điện thoại Android hoặc iPhone. Bản iPhone tải từ App Store, bản Android tải từ Google Play. Lễ tân dùng tiện ích lễ tân trên trình duyệt Chrome ở máy tính quầy, tải từ Chrome Web Store. Chủ khách sạn và khách chỉ cần trình duyệt, không phải cài gì.',
      },
      {
        q: 'Có thể bắt đầu từng phần không?',
        a: 'Có. Bắt đầu với trang quản trị và tiện ích lễ tân để nhận phòng và nhận yêu cầu của khách. Khi có đội buồng phòng, thêm ứng dụng nhân viên. Nếu đang dùng phần mềm quản lý khách sạn, bật kết nối để lấy danh sách phòng tự động. Dữ liệu vẫn giữ nguyên suốt quá trình.',
      },
      {
        q: 'Bắt đầu dùng như thế nào?',
        a: 'Bạn để lại thông tin, đội ngũ StayFlow tư vấn gói phù hợp và tạo khách sạn của bạn trên StayFlow. Chủ khách sạn nhập danh sách phòng (hoặc lấy từ phần mềm quản lý khách sạn đang dùng), tạo tài khoản và cấp quyền cho nhân viên. Nhân viên cài ứng dụng, lễ tân cài tiện ích, rồi chạy thử với vài phòng đầu tiên.',
      },
    ],
  },
  events: {
    eyebrow: 'Sự kiện',
    title: 'Sự kiện & Khuyến mãi',
    desc: 'Cập nhật các sự kiện, chương trình và ưu đãi mới nhất từ StayFlow.',
  },
  apps: {
    eyebrow: 'Tải ứng dụng',
    title: 'Mỗi vị trí một công cụ phù hợp',
    desc: 'Chủ khách sạn dùng trang quản trị trên trình duyệt. Lễ tân dùng tiện ích lễ tân trên Chrome ở máy tính quầy. Nhân viên dùng ứng dụng trên điện thoại Android hoặc iPhone. Khách quét mã QR để mở trang dịch vụ. Tất cả cùng nằm trong StayFlow.',
    heroStats: [
      { value: '3 vai trò', label: 'Quản lý • Nhân viên • Lễ tân' },
      { value: 'Android & iPhone', label: 'Ứng dụng nhân viên trên App Store và Google Play' },
      { value: '1 tiện ích', label: 'Tiện ích lễ tân cho trình duyệt Chrome' },
    ],
    roles: [
      {
        key: 'manager',
        title: 'Quản lý',
        desc: 'Xem ca làm, hoạt động của nhân viên và công việc ngay trên điện thoại.',
        points: [
          'Ai đang trong ca và đang làm việc gì',
          'Cấp quyền trong phạm vi được giao',
          'Được báo khi có việc chuyển về lễ tân',
        ],
        badge: 'Dành cho quản lý',
        helper: 'Dùng ứng dụng nhân viên, không cần chọn ca. Chủ khách sạn dùng thêm trang quản trị trên trình duyệt.',
      },
      {
        key: 'staff',
        title: 'Nhân viên',
        desc: 'Chọn ca, nhận việc của bộ phận mình và chụp ảnh báo xong.',
        points: ['Việc chờ nhận, đang làm và đã làm', 'Nhắn tin với khách, gửi ảnh và video', 'Bộ đàm nhấn giữ để nói'],
        badge: 'Dành cho nhân viên',
        helper: 'Dành cho buồng phòng và nhân viên vận hành, trên điện thoại Android và iPhone.',
      },
      {
        key: 'reception',
        title: 'Lễ tân',
        desc: 'Nhận phòng, đưa mã QR và giao yêu cầu ngay tại quầy.',
        points: [
          'Nhận phòng, in mã QR, tra mã của khách',
          'Giao người khi việc quá hạn mà chưa ai nhận',
          'Lấy phòng từ phần mềm quản lý khách sạn đang dùng',
        ],
        badge: 'Dành cho lễ tân',
        helper: 'Tiện ích lễ tân trên Chrome ở máy tính quầy; dùng thêm ứng dụng nhân viên khi rời quầy.',
      },
    ],
    actions: {
      getOn: 'Tải về trên',
      appStore: 'App Store',
      playStore: 'Google Play',
      chromeExtension: 'Cài tiện ích lễ tân',
      chromeExtensionDesc: 'Chrome Web Store — cho máy tính ở quầy lễ tân',
      staffApp: 'Ứng dụng nhân viên',
      staffAppDesc: 'Cho quản lý, nhân viên và lễ tân khi rời quầy. Chạy trên điện thoại Android và iPhone.',
      chromeStore: 'Chrome Web Store',
      qrAppStore: 'Quét mã bằng iPhone để tải ứng dụng',
      qrPlayStore: 'Quét mã bằng điện thoại Android để tải ứng dụng',
      qrChrome: 'Quét mã để mở trang tiện ích, rồi cài trên máy tính quầy',
    },
    noteTitle: 'Chủ khách sạn và khách không cần cài gì',
    noteDesc:
      'Trang quản trị và trang dịch vụ cho khách mở ngay trên trình duyệt. Chỉ nhân viên cài ứng dụng trên điện thoại, và lễ tân cài tiện ích trên Chrome.',
    noteCta: 'Cần hỗ trợ cài đặt?',
  },
  form: {
    panelTitle: 'Bắt đầu cùng StayFlow',
    panelDesc: 'Đăng ký dùng thử hoặc hẹn xem demo.',
    pausePhotos: 'Tạm dừng chuyển ảnh',
    resumePhotos: 'Tiếp tục chuyển ảnh',
    viewPhoto: 'Xem ảnh khách sạn',
    photoCredit: 'Ảnh',

    title: 'Sẵn sàng để khách sạn vận hành nhẹ nhàng hơn?',
    desc: 'Để lại thông tin để dùng thử miễn phí hoặc hẹn xem demo. Đội ngũ StayFlow sẽ liên hệ, tư vấn gói phù hợp và cùng bạn chạy thử trên vài phòng đầu tiên.',
    fields: [
      { name: 'fullname', label: 'Họ và tên' },
      { name: 'phone', label: 'Số điện thoại', type: 'tel' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'need', label: 'Bạn đang cần gì?' },
      { name: 'note', label: 'Ghi chú thêm', type: 'textarea', optional: true },
    ],
    cta: 'Đăng ký dùng thử miễn phí',
    submitting: 'Đang gửi đăng ký…',
    successTitle: 'Đăng ký thành công!',
    success:
      'Cảm ơn bạn đã quan tâm đến StayFlow. Đội ngũ của chúng tôi sẽ gọi điện hoặc gửi email để hướng dẫn bạn dùng thử trong thời gian sớm nhất.',
    again: 'Gửi đăng ký khác',
    error: 'Gửi đăng ký không thành công. Vui lòng thử lại hoặc liên hệ theo thông tin bên dưới.',
    validation: 'Vui lòng điền họ tên, số điện thoại, email hợp lệ và nhu cầu của bạn.',
    captcha: 'Vui lòng tích vào ô "Tôi không phải là người máy" rồi gửi lại.',
    unavailable:
      'Hệ thống xác minh tạm thời gián đoạn nên chưa gửi được đăng ký. Vui lòng thử lại sau ít phút hoặc gửi email tới info@diid.vn.',
    duplicate:
      'Email hoặc số điện thoại này đã có đăng ký dùng thử đang được xử lý. Quý khách vui lòng kiểm tra hộp thư để theo dõi tiến trình. Xin cảm ơn Quý khách.',
  },
  footer: {
    brand:
      'StayFlow giúp khách sạn và các cơ sở lưu trú quản lý khách, yêu cầu của khách, việc của nhân viên và tình trạng phòng ở cùng một nơi.',
    columns: [
      {
        title: 'Giải pháp',
        items: [
          { label: 'Trang dịch vụ cho khách', page: 'guide', topic: 'guest' },
          { label: 'Tiện ích lễ tân', page: 'guide', topic: 'extension' },
          { label: 'Ứng dụng nhân viên', page: 'guide', topic: 'mobile' },
          { label: 'Trang quản trị', page: 'guide', topic: 'console' },
        ],
      },
      {
        title: 'Về StayFlow',
        items: [
          { label: 'Tính năng', href: '#tinh-nang' },
          { label: 'Vai trò', href: '#vai-tro' },
          { label: 'Bảng giá', href: '#bang-gia' },
          { label: 'Video demo', href: '#xem-demo' },
        ],
      },
      {
        title: 'Hỗ trợ',
        items: [
          { label: 'Hướng dẫn sử dụng', page: 'guide' },
          { label: 'Xử lý sự cố', page: 'guide', topic: 'support' },
          { label: 'Hỏi đáp', href: '#faq' },
          { label: 'Kênh YouTube', href: YOUTUBE_CHANNEL_URL },
        ],
      },
      {
        title: 'Pháp lý',
        items: [
          { label: 'Chính sách bảo mật', page: 'privacy' },
          { label: 'Điều khoản sử dụng', page: 'terms' },
        ],
      },
    ],
    company: 'Công ty TNHH Phát triển Trí tuệ số (DiiD)',
    contact: [
      { label: 'Email', value: 'info@diid.vn', href: 'mailto:info@diid.vn' },
      { label: 'Địa chỉ', value: '188 Đường 30 tháng 4, Phường Hòa Cường, Thành phố Đà Nẵng, Việt Nam' },
    ],
    follow: 'Theo dõi StayFlow',
    getApp: 'Tải ứng dụng nhân viên',
    copyright: '© 2026 StayFlow. Bảo lưu mọi quyền.',
  },
  productTour: {
    title: 'Mỗi vai trò một màn hình riêng',
    desc: 'Cùng một hệ thống, phù hợp với cách làm việc của từng người.',
    guideCta: 'Xem hướng dẫn chi tiết',
    zoom: 'Phóng to màn hình',
    close: 'Đóng ảnh',
    roles: [
      {
        label: 'Khách lưu trú',
        title: 'Khách cần gì, gửi ngay trên điện thoại',
        features: ['Gửi yêu cầu dịch vụ', 'Theo dõi tiến độ xử lý', 'Nhắn với nhân viên'],
        details: [
          'Gọi dọn phòng, xin thêm đồ dùng hoặc báo sự cố ngay trên điện thoại, không cần cài ứng dụng.',
          'Xem yêu cầu đang được tiếp nhận hay xử lý ngay trong trang dịch vụ.',
          'Trao đổi với nhân viên ngay trong yêu cầu để giữ thông tin ở cùng một nơi.',
        ],
        shots: ['Gửi yêu cầu dịch vụ', 'Theo dõi tiến độ xử lý', 'Nhắn với nhân viên'],
      },
      {
        label: 'Lễ tân',
        title: 'Điều phối công việc ngay tại quầy',
        features: ['Quản lý thông tin lưu trú', 'Cấp mã QR cho khách', 'Điều phối yêu cầu'],
        details: [
          'Theo dõi khách đang lưu trú và mở thông tin từng phòng ngay tại quầy.',
          'Xem chi tiết kỳ lưu trú và cấp mã QR để khách kết nối với phòng.',
          'Theo dõi và điều phối các yêu cầu đến bộ phận phụ trách.',
        ],
        shots: ['Lưu trú', 'Chi tiết lưu trú', 'Điều phối'],
      },
      {
        label: 'Nhân viên',
        title: 'Nhận việc và phối hợp trong ca',
        features: ['Theo dõi ca làm việc', 'Trao đổi cùng đồng nghiệp', 'Liên lạc qua bộ đàm'],
        details: [
          'Xem ca làm việc và các công việc cần xử lý trên điện thoại.',
          'Trao đổi trong kênh nội bộ để phối hợp cùng đồng nghiệp.',
          'Liên lạc bằng giọng nói qua bộ đàm ngay trong ứng dụng.',
        ],
        shots: ['Ca làm việc', 'Kênh trao đổi', 'Bộ đàm'],
      },
      {
        label: 'Chủ cơ sở',
        title: 'Nắm tình hình cơ sở từ một nơi',
        features: ['Theo dõi tình trạng phòng', 'Quản lý nhân viên', 'Phân quyền theo trách nhiệm'],
        details: [
          'Xem phòng đang có khách, sẵn sàng hoặc cần dọn trong màn hình tổng quan.',
          'Quản lý đội ngũ nhân viên làm việc tại cơ sở.',
          'Thiết lập quyền truy cập phù hợp với trách nhiệm của từng người.',
        ],
        shots: ['Tổng quan phòng', 'Quản lý nhân viên', 'Phân quyền'],
      },
    ],
  },
  scenarios: {
    title: 'StayFlow trong một ngày vận hành',
    desc: 'Từ việc khách cần đến người xử lý — xem StayFlow kết nối từng bước.',
    note: 'Tình huống và hình ảnh minh họa',
    flowLabel: 'Cách xử lý trên StayFlow',
    items: [
      {
        kind: 'homestay',
        title: 'Homestay 8 phòng',
        situation: 'Khách cần thêm khăn',
        photoAlt: 'Ngôi nhà lưu trú nhỏ với sân vườn và nhiều ánh sáng',
        steps: [
          {
            title: 'Khách gửi',
          },
          {
            title: 'Nhân viên nhận',
          },
          {
            title: 'Chủ theo dõi',
          },
        ],
      },
      {
        kind: 'hotel',
        title: 'Khách sạn 40 phòng',
        situation: 'Dọn phòng sau khi khách trả',
        photoAlt: 'Khách và nhân viên trao đổi tại quầy lễ tân',
        steps: [
          {
            title: 'Lễ tân giao',
          },
          {
            title: 'Buồng phòng dọn',
          },
          {
            title: 'Lễ tân kiểm tra',
          },
        ],
      },
      {
        kind: 'apartment',
        title: 'Căn hộ dịch vụ',
        situation: 'Chủ kiểm tra phòng từ xa',
        photoAlt: 'Phòng khách căn hộ sáng thoáng với ban công',
        steps: [
          {
            title: 'Cập nhật phòng',
          },
          {
            title: 'StayFlow tổng hợp',
          },
          {
            title: 'Chủ xem từ xa',
          },
        ],
      },
    ],
  },
  ctaBand: {
    title: 'Sẵn sàng vận hành khách sạn gọn gàng hơn?',
    desc: 'Đội ngũ StayFlow tư vấn gói phù hợp và cùng bạn chạy thử trên vài phòng đầu tiên.',
    primary: 'Dùng thử miễn phí',
    secondary: 'Nhắn Zalo tư vấn',
  },
  common: {
    sectionEcosystem: 'Hệ sinh thái',
    langNames: { vi: 'Tiếng Việt', en: 'English', ko: '한국어' },
    themeToLight: 'Chuyển sang giao diện sáng',
    themeToDark: 'Chuyển sang giao diện tối',
    siteTitle: 'StayFlow — Nền tảng vận hành cho cơ sở lưu trú',
    siteDescription:
      'StayFlow — Nền tảng vận hành lưu trú: đăng ký lưu trú và QR cho khách, điều phối yêu cầu theo SLA, ứng dụng nhân viên Android và iPhone, đồng bộ được với các PMS khách sạn đang dùng.',
    brochureTitle: 'StayFlow — Hồ sơ sản phẩm',
    backToTop: 'Lên đầu trang',
    zaloChat: 'Chat Zalo với StayFlow',
    audienceTabs: 'Vai trò',
  },
  mockup: {
    hotelName: 'Grand Riverside Hotel',
    metrics: [
      { k: 'Khách đang ở', s: 'hôm nay' },
      { k: 'Yêu cầu chờ nhận', s: 'sắp tới giờ nhắc' },
      { k: 'Phòng cần dọn', s: 'sau khi trả phòng' },
      { k: 'Nhân viên trong ca', s: 'sẵn sàng nhận việc' },
    ],
    roomCount: '20 phòng',
    roomLegend: ['Sẵn sàng', 'Đang ở', 'Cần dọn', 'Có lịch nhận', 'Bảo trì'],
    receptionQueue: 'Yêu cầu chờ giao người',
    roomPrefix: 'Phòng',
    pendingStatus: ['Chờ nhận', 'Đã nhắc', 'Chuyển lễ tân'],
    newBadge: 'Mới',
    serviceLabels: ['Dọn phòng', 'Bổ sung vật dụng', 'Báo sự cố'],
    guestPortalSub: 'Trang dịch vụ trên điện thoại',
    noApp: 'Không cần cài ứng dụng',
    guestSteps: ['Quét mã QR', 'Chọn dịch vụ', 'Theo dõi tiến độ'],
    assistantItems: ['Lấy tình trạng phòng từ phần mềm quản lý', 'Biết khách trả phòng, tự tạo việc dọn'],
    assistantCta: 'Kết nối phần mềm',
  },
};
