import type { DocumentContent } from '../document';

/* Source: "Điều khoản sử dung.docx".
   Vietnamese source text, transcribed verbatim; clause numbering lives in `number`. */
export const termsVi: DocumentContent = {
  meta: {
    title: 'Điều khoản sử dụng StayFlow',
    description:
      'Điều khoản sử dụng này (“Điều khoản”) quy định nguyên tắc chung về truy cập và sử dụng StayFlow. Điều khoản được đọc cùng Thỏa thuận Dịch vụ, Chính sách bảo vệ dữ liệu cá nhân, DPA khi áp dụng và Tài liệu sản phẩm do DiiD công bố hợp lệ. Mỗi văn bản chỉ ràng buộc trong phạm vi đối tượng và quan hệ pháp lý tương ứng.',
  },
  contactCard: {
    title: 'Bạn có câu hỏi về điều khoản?',
    desc: 'Gửi yêu cầu qua email để được hỗ trợ về nội dung của điều khoản sử dụng này.',
    cta: 'Gửi email',
    email: 'info@diid.vn',
  },
  ui: {
    tocHeading: 'Nội dung điều khoản',
    tocMobileHeading: 'Mục lục điều khoản',
    tocAria: 'Mục lục điều khoản',
    anchorLabel: 'Liên kết tới mục',
  },
  sections: [
    {
      id: 'pham-vi-ap-dung-va-chap-nhan-dieu-khoan',
      number: '1',
      title: 'Phạm vi áp dụng và chấp nhận Điều khoản',
      blocks: [
        {
          kind: 'p',
          text: 'Điều khoản này quy định nguyên tắc truy cập, sử dụng và quản lý việc sử dụng StayFlow do Công ty TNHH Phát triển Trí tuệ số (DiiD) cung cấp. Điều khoản áp dụng tương ứng với tư cách và phạm vi sử dụng của Khách hàng, Đơn vị quản lý, Người dùng, Khách lưu trú và chủ thể khác được cấp quyền hợp lệ.',
        },
        {
          kind: 'p',
          text: 'Đối với Khách hàng, quyền và nghĩa vụ sử dụng Dịch vụ được xác lập theo Thỏa thuận Dịch vụ và các tài liệu được dẫn chiếu hợp lệ. Người đại diện giao kết hoặc chấp nhận thay tổ chức phải có thẩm quyền phù hợp; việc được cấp tài khoản không mặc nhiên làm phát sinh quyền đại diện.',
        },
        {
          kind: 'p',
          text: 'Đối với Người dùng và Khách lưu trú, DiiD hoặc Khách hàng, theo vai trò tương ứng, cung cấp cơ hội tiếp cận Điều khoản trước khi người đó xác nhận chấp nhận theo cơ chế áp dụng cho chức năng đang sử dụng. Trường hợp hệ thống có chức năng xác nhận, việc chấp nhận được thực hiện bằng hành vi chủ động phù hợp và có thể được ghi nhận theo khả năng của hệ thống.',
        },
        {
          kind: 'p',
          text: 'Việc chỉ mở đường dẫn, quét mã QR, truy cập trang thông tin, đăng nhập hoặc tiếp tục sử dụng không mặc nhiên được coi là sự đồng ý đối với mọi hoạt động xử lý dữ liệu cá nhân. Sự đồng ý xử lý dữ liệu cá nhân, khi pháp luật yêu cầu, phải được thông báo, tiếp nhận và chứng minh riêng theo đúng mục đích, vai trò và quy định áp dụng.',
        },
        {
          kind: 'p',
          text: 'Nếu không đồng ý với nội dung Điều khoản áp dụng cho mình, người sử dụng không nên xác nhận chấp nhận và có thể liên hệ Khách hàng hoặc DiiD để được giải thích về quyền, nghĩa vụ và phương thức tiếp cận dịch vụ hợp pháp khác, nếu có.',
        },
      ],
    },
    {
      id: 'dinh-nghia',
      number: '2',
      title: 'Định nghĩa',
      blocks: [
        {
          kind: 'p',
          lead: 'DiiD/Chúng tôi/Nhà cung cấp',
          text: 'Công ty TNHH Phát triển Trí tuệ số, đơn vị cung cấp giải pháp StayFlow.',
        },
        {
          kind: 'p',
          lead: 'StayFlow/Phần mềm/Dịch vụ',
          text: 'Giải pháp hỗ trợ quản lý và vận hành cơ sở lưu trú, bao gồm các thành phần được cung cấp theo gói dịch vụ, cấu hình và phiên bản tương ứng.',
        },
        {
          kind: 'p',
          lead: 'Khách hàng',
          text: 'Tổ chức, hộ kinh doanh hoặc chủ thể có tư cách phù hợp ký Thỏa thuận Dịch vụ với DiiD hoặc được DiiD xác nhận quyền sử dụng theo thỏa thuận hợp lệ.',
        },
        {
          kind: 'p',
          lead: 'Cơ sở lưu trú/Cơ sở',
          text: 'Khách sạn, resort, villa hoặc mô hình lưu trú khác do Khách hàng quản lý trên StayFlow.',
        },
        {
          kind: 'p',
          lead: 'Người dùng',
          text: 'Chủ cơ sở, quản lý, lễ tân, nhân viên hoặc người khác được cấp tài khoản/quyền truy cập theo nhiệm vụ.',
        },
        {
          kind: 'p',
          lead: 'Khách lưu trú',
          text: 'Cá nhân sử dụng các chức năng dành cho khách, bao gồm trang của khách (PWA), trên cơ sở lượt lưu trú, yêu cầu hoặc quyền truy cập hợp lệ.',
        },
        {
          kind: 'p',
          lead: 'Đơn vị quản lý',
          text: 'Tổ chức hoặc cá nhân được giao quản lý, tạo cơ sở, hỗ trợ Khách hàng trong phạm vi hợp tác và quyền được cấp.',
        },
        {
          kind: 'p',
          lead: 'Quản trị hệ thống',
          text: 'Tài khoản ở cấp quản trị được DiiD phân quyền theo trách nhiệm và mục đích vận hành hợp pháp.',
        },
        {
          kind: 'p',
          lead: 'PMS',
          text: 'Phần mềm quản lý cơ sở lưu trú; có thể là PMS do DiiD cung cấp trong gói đầy đủ hoặc PMS của bên thứ ba được kết nối theo phạm vi hỗ trợ.',
        },
        {
          kind: 'p',
          lead: 'Dữ liệu Khách hàng',
          text: 'Dữ liệu do Khách hàng, Người dùng, Khách lưu trú hoặc hệ thống được Khách hàng cho phép cung cấp, tạo ra hoặc đồng bộ trên StayFlow, bao gồm thông tin nghiệp vụ, khách, lưu trú, nhân viên, giao dịch, tệp và cấu hình.',
        },
        {
          kind: 'p',
          lead: 'Dịch vụ bên thứ ba',
          text: 'Các dịch vụ, hệ thống hoặc hạ tầng độc lập được tích hợp hoặc sử dụng để hỗ trợ StayFlow, như PMS ngoài, dịch vụ hóa đơn, email, thông báo, phân phối ứng dụng, lưu trữ hoặc hạ tầng kỹ thuật.',
        },
        {
          kind: 'p',
          lead: 'Thỏa thuận Dịch vụ',
          text: 'Hợp đồng, phụ lục, báo giá được chấp thuận, đơn đặt hàng hoặc thỏa thuận thương mại có hiệu lực giữa DiiD và Khách hàng.',
        },
        {
          kind: 'p',
          lead: 'DPA',
          text: 'Thỏa thuận xử lý dữ liệu cá nhân được xác lập giữa các bên tương ứng với vai trò và hoạt động xử lý thực tế.',
        },
        {
          kind: 'p',
          lead: 'Tài liệu sản phẩm',
          text: 'Hướng dẫn, mô tả chức năng, thông báo phiên bản và các tài liệu kỹ thuật/vận hành do DiiD công bố hợp lệ.',
        },
      ],
    },
    {
      id: 'tai-khoan-xac-thuc-va-bao-mat-truy-cap',
      number: '3',
      title: 'Tài khoản, xác thực và bảo mật truy cập',
      blocks: [
        {
          kind: 'p',
          text: 'Người dùng phải sử dụng đúng tài khoản, vai trò, cơ sở và phạm vi nhiệm vụ được phân quyền. Khách hàng chịu trách nhiệm đề nghị cấp, kiểm tra, điều chỉnh và thu hồi quyền của nhân sự thuộc phạm vi quản lý của mình; DiiD chịu trách nhiệm quản lý các tài khoản và quyền thuộc phạm vi quản trị của DiiD.',
        },
        {
          kind: 'p',
          text: 'Người dùng có trách nhiệm bảo mật mật khẩu, mã xác minh, phiên đăng nhập, mã truy cập, token và mã QR. Không được chia sẻ các thông tin này cho người không có thẩm quyền; trường hợp tính năng cho phép chia sẻ cho đối tượng hợp lệ thì chỉ chia sẻ đúng mục đích và thời hạn.',
        },
        {
          kind: 'p',
          text: 'Khi có dấu hiệu rủi ro hoặc thay đổi quyền, DiiD có thể áp dụng biện pháp bảo mật hợp lý như yêu cầu xác minh lại, kết thúc phiên, giới hạn truy cập hoặc khóa tài khoản; việc thực hiện tuân theo Thỏa thuận Dịch vụ và quy định pháp luật áp dụng.',
        },
        {
          kind: 'p',
          text: 'Người sử dụng phải thông báo kịp thời cho Khách hàng hoặc DiiD qua kênh chính thức khi phát hiện tài khoản, mã QR, thiết bị hoặc thông tin xác thực bị mất, lộ, chiếm dụng hoặc sử dụng bất thường.',
        },
      ],
    },
    {
      id: 'quyen-su-dung-va-pham-vi-dich-vu',
      number: '4',
      title: 'Quyền sử dụng và phạm vi Dịch vụ',
      blocks: [
        {
          kind: 'p',
          text: 'Trong thời hạn và phạm vi được xác lập theo Thỏa thuận Dịch vụ, DiiD cho phép Khách hàng truy cập và sử dụng StayFlow theo quyền có giới hạn, không độc quyền và không được chuyển giao/cấp lại trái thỏa thuận; không có sự chuyển giao quyền sở hữu phần mềm.',
        },
        {
          kind: 'p',
          text: 'Các chức năng được sử dụng phụ thuộc gói dịch vụ, phiên bản, quyền tài khoản, cấu hình, thiết bị và các kết nối được hỗ trợ. Việc một mục chức năng xuất hiện trên giao diện không mặc nhiên có nghĩa mọi Khách hàng đều được cấp quyền sử dụng mục đó.',
        },
        {
          kind: 'p',
          text: 'Phụ lục 01 mô tả tổng quan các thành phần và nguyên tắc vận hành. Phạm vi cam kết cụ thể được xác định trong Thỏa thuận Dịch vụ và tài liệu sản phẩm áp dụng tại thời điểm cung cấp; tài liệu hướng dẫn kỹ thuật không tự thay đổi quyền hoặc nghĩa vụ cốt lõi đã thỏa thuận.',
        },
        {
          kind: 'p',
          text: 'Việc đăng ký dùng thử, nếu được mở, là yêu cầu để DiiD xem xét cấp quyền dùng thử theo điều kiện được thông báo; không mặc nhiên tạo hợp đồng thương mại hoặc nghĩa vụ cung cấp Dịch vụ vô thời hạn.',
        },
      ],
    },
    {
      id: 'trach-nhiem-cua-khach-hang-va-nguoi-dung',
      number: '5',
      title: 'Trách nhiệm của Khách hàng và Người dùng',
      blocks: [
        {
          kind: 'p',
          text: 'Khách hàng tổ chức vận hành cơ sở lưu trú, phân công nhiệm vụ, quản lý tài khoản nội bộ, kiểm soát thông tin khai báo và xác định các thao tác nghiệp vụ cần người có thẩm quyền phê duyệt.',
        },
        {
          kind: 'p',
          text: 'Khách hàng và Người dùng phải kiểm tra độ chính xác, thẩm quyền và căn cứ hợp pháp trước khi xác nhận đặt phòng, nhận/trả phòng, giá, thu/chi, hóa đơn, công nợ, kho, công việc và dữ liệu khách lưu trú; đồng thời phối hợp sửa sai khi phát hiện thông tin không chính xác.',
        },
        {
          kind: 'p',
          text: 'Khách hàng bảo đảm quyền hợp pháp đối với dữ liệu, tài khoản, hệ thống PMS và các thành phần bên thứ ba mà mình kết nối, chỉ dẫn hoặc đưa vào sử dụng; không yêu cầu DiiD thực hiện hoạt động trái pháp luật hoặc vượt quyền đã xác lập.',
        },
        {
          kind: 'p',
          text: 'Người dùng không được đưa thông tin, hình ảnh giấy tờ hoặc tệp có dữ liệu cá nhân không cần thiết vào trường ghi chú, hội thoại hoặc vị trí lưu trữ tự do. Khi nghiệp vụ buộc phải sử dụng dữ liệu này, phải tuân thủ mục đích, phân quyền và hướng dẫn bảo vệ dữ liệu áp dụng.',
        },
        {
          kind: 'p',
          text: 'Khách hàng duy trì thiết bị, kết nối, môi trường sử dụng và sự hợp tác cần thiết để vận hành. DiiD chịu trách nhiệm đối với phần hạ tầng và công việc mà mình trực tiếp nhận cung cấp theo thỏa thuận.',
        },
      ],
    },
    {
      id: 'du-lieu-khach-hang-va-du-lieu-ca-nhan',
      number: '6',
      title: 'Dữ liệu Khách hàng và dữ liệu cá nhân',
      blocks: [
        {
          kind: 'p',
          text: 'Khách hàng giữ các quyền và lợi ích hợp pháp đối với Dữ liệu Khách hàng thuộc quyền quản lý của mình. Việc sử dụng StayFlow không làm chuyển quyền sở hữu dữ liệu sang DiiD; DiiD chỉ được tiếp cận và xử lý trong phạm vi cần thiết để cung cấp, vận hành, bảo vệ, hỗ trợ và thực hiện nghĩa vụ hợp pháp.',
        },
        {
          kind: 'p',
          text: 'Đối với dữ liệu khách lưu trú và nghiệp vụ mà Khách hàng quyết định mục đích, phạm vi xử lý, vai trò và nghĩa vụ giữa Khách hàng với DiiD được xác định theo hoạt động thực tế và DPA khi có hiệu lực. Đối với dữ liệu mà DiiD tự quyết định mục đích xử lý như dữ liệu liên hệ, quản lý tài khoản nhà cung cấp và yêu cầu hỗ trợ thuộc phạm vi của mình, DiiD thực hiện nghĩa vụ theo vai trò pháp lý tương ứng.',
        },
        {
          kind: 'p',
          text: 'Việc xử lý dữ liệu cá nhân phải có căn cứ phù hợp, thông tin minh bạch và phạm vi cần thiết theo pháp luật. Khách hàng chịu trách nhiệm về căn cứ và tính chính xác của dữ liệu mà mình chủ động thu thập, cung cấp hoặc yêu cầu DiiD xử lý; DiiD vẫn phải thực hiện đầy đủ trách nhiệm thuộc vai trò và phạm vi công việc của mình.',
        },
        {
          kind: 'p',
          text: 'Khi một hoạt động xử lý yêu cầu sự đồng ý của chủ thể dữ liệu, việc thông báo và tiếp nhận sự đồng ý phải rõ ràng, theo từng mục đích và có thể kiểm chứng. Việc chấp nhận Điều khoản này, đăng nhập hoặc quét mã QR không thay thế sự đồng ý đối với dữ liệu cá nhân trong các trường hợp luật yêu cầu; im lặng không được coi là đồng ý.',
        },
        {
          kind: 'p',
          text: 'Chủ thể dữ liệu có thể gửi yêu cầu liên quan đến dữ liệu cá nhân qua cơ sở lưu trú đang quản lý dữ liệu hoặc qua kênh liên hệ DiiD tại Điều 17. Bên tiếp nhận xác minh và xử lý hoặc phối hợp chuyển đến bên có trách nhiệm, phù hợp vai trò, thỏa thuận và thời hạn pháp luật áp dụng.',
        },
        {
          kind: 'p',
          text: 'Thời hạn lưu trữ, việc hạn chế, hoàn trả, xóa, hủy hoặc khử nhận dạng dữ liệu thực hiện theo mục đích và căn cứ xử lý, DPA, chính sách liên quan và yêu cầu pháp luật. Dữ liệu thuộc hồ sơ mà cơ sở lưu trú phải lưu theo pháp luật không mặc nhiên bị xóa toàn bộ ngay khi khách trả phòng. Dữ liệu không cần thiết tiếp tục lưu phải được xử lý theo quy định áp dụng.',
        },
        {
          kind: 'p',
          text: 'DiiD không bán Dữ liệu Khách hàng và không tự ý sử dụng dữ liệu nghiệp vụ do Khách hàng kiểm soát cho mục đích độc lập ngoài phạm vi hợp pháp đã xác lập. Thông tin chi tiết về loại dữ liệu, mục đích, người nhận và quyền của chủ thể được trình bày tại Chính sách bảo vệ dữ liệu cá nhân, thông báo tương ứng và DPA khi áp dụng.',
        },
      ],
    },
    {
      id: 'pms-tich-hop-va-dich-vu-ben-thu-ba',
      number: '7',
      title: 'PMS, tích hợp và Dịch vụ bên thứ ba',
      blocks: [
        {
          kind: 'p',
          text: 'StayFlow có PMS do DiiD phát triển trong phạm vi gói dịch vụ tương ứng và có thể hỗ trợ kết nối PMS của bên thứ ba. Các tích hợp khác, gồm hóa đơn điện tử, thư điện tử, thông báo và dịch vụ kỹ thuật, chỉ được sử dụng trong phạm vi đã được cấu hình và hỗ trợ.',
        },
        {
          kind: 'p',
          text: 'Loại dữ liệu, chiều đồng bộ, trường trạng thái, tần suất và thời điểm cập nhật phụ thuộc hệ thống đối tác, quyền được cấp và cấu hình. DiiD không mặc nhiên cam kết đồng bộ hai chiều đối với mọi dữ liệu hoặc bảo đảm dữ liệu của hệ thống ngoài luôn chính xác và sẵn sàng.',
        },
        {
          kind: 'p',
          text: 'Khách hàng phải có quyền hợp pháp khi cho phép kết nối PMS, tài khoản hoặc dịch vụ bên thứ ba. DiiD chịu trách nhiệm về việc tích hợp thuộc phạm vi đã cam kết, nhưng không kiểm soát những thay đổi độc lập của nhà cung cấp bên thứ ba; DiiD phối hợp xử lý hoặc thông báo khi thay đổi đó ảnh hưởng đáng kể đến Dịch vụ.',
        },
        {
          kind: 'p',
          text: 'Việc sử dụng dịch vụ hạ tầng, lưu trữ, email, thông báo hoặc tích hợp không đồng nghĩa toàn bộ Dữ liệu Khách hàng được chuyển cho dịch vụ đó. Phạm vi dữ liệu thực tế, vai trò các bên, việc truyền hoặc xử lý ở nước ngoài nếu có phải được xác định và thông báo theo tài liệu bảo vệ dữ liệu và yêu cầu pháp luật liên quan. Không mặc nhiên khẳng định mọi thành phần kỹ thuật đều xử lý dữ liệu trong lãnh thổ Việt Nam.',
        },
        {
          kind: 'p',
          text: 'Dịch vụ độc lập của bên thứ ba có thể có điều kiện sử dụng riêng. Khách hàng hoặc người sử dụng được thông tin về điều kiện tương ứng khi việc sử dụng thực tế đòi hỏi chấp nhận trực tiếp với bên thứ ba. DiiD không chuyển giao trách nhiệm pháp lý bắt buộc của mình cho bên thứ ba chỉ bằng nội dung dẫn chiếu này.',
        },
      ],
    },
    {
      id: 'van-hanh-dich-vu-ho-tro-va-thay-doi',
      number: '8',
      title: 'Vận hành Dịch vụ, hỗ trợ và thay đổi',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD thực hiện các biện pháp hợp lý để vận hành, bảo vệ, duy trì và hỗ trợ StayFlow trong phạm vi đã cam kết. Dịch vụ có thể gián đoạn vì bảo trì, sự cố hệ thống, kết nối, nhà cung cấp khác, sự kiện bất khả kháng hoặc nguyên nhân khách quan; các trường hợp này được xử lý theo mức độ trách nhiệm thực tế và Thỏa thuận Dịch vụ.',
        },
        {
          kind: 'p',
          text: 'DiiD có thể cập nhật chức năng, giao diện, yêu cầu tương thích và biện pháp bảo mật. Nếu thay đổi ảnh hưởng đáng kể đến quyền hoặc nghĩa vụ đã giao kết, việc thông báo hoặc chấp thuận được thực hiện theo Điều 16 và Thỏa thuận Dịch vụ.',
        },
        {
          kind: 'p',
          text: 'Khách hàng, Người dùng và Khách lưu trú có thể liên hệ hỗ trợ qua chức năng hoặc kênh chính thức được công bố. Không gửi mật khẩu, mã xác thực, token và dữ liệu nhạy cảm không cần thiết qua kênh hỗ trợ không được chỉ định.',
        },
        {
          kind: 'p',
          text: 'Mức cam kết về thời gian sẵn sàng, thời gian phản hồi/khắc phục, hỗ trợ ngoài giờ, sao lưu hoặc bồi thường chỉ được xác định theo Thỏa thuận Dịch vụ hoặc cam kết có hiệu lực khác.',
        },
      ],
    },
    {
      id: 'phi-su-dung-stayflow-va-giao-dich-tai-co-so',
      number: '9',
      title: 'Phí sử dụng StayFlow và giao dịch tại cơ sở',
      blocks: [
        {
          kind: 'p',
          text: 'Phí phần mềm, gói dịch vụ, hình thức thanh toán, thời hạn, gia hạn, hoàn hoặc khấu trừ phí giữa DiiD và Khách hàng do Thỏa thuận Dịch vụ và tài liệu thương mại hợp lệ điều chỉnh.',
        },
        {
          kind: 'p',
          text: 'Tiền phòng, dịch vụ, hàng hóa, phụ thu, đặt cọc, công nợ và khoản thanh toán mà Khách lưu trú thực hiện với cơ sở lưu trú là giao dịch giữa khách với Khách hàng, không mặc nhiên là khoản DiiD thu hoặc cung cấp trực tiếp, trừ khi có thỏa thuận và thực tế cung cấp khác.',
        },
        {
          kind: 'p',
          text: 'Khi Khách hàng sử dụng chức năng bán hàng/dịch vụ trên PWA, Khách hàng có trách nhiệm công khai và bảo đảm chính xác thông tin về hàng hóa/dịch vụ, giá, thuế, phí, điều kiện đặt/hủy/đổi, hoàn tiền và chính sách giải quyết yêu cầu của khách trước khi xác nhận giao dịch theo quy định áp dụng. DiiD chịu trách nhiệm về chức năng kỹ thuật và nghĩa vụ thuộc phần dịch vụ do mình cung cấp.',
        },
        {
          kind: 'p',
          text: 'Việc gửi yêu cầu, tạo đơn, lập hóa đơn nội bộ hoặc bản nháp trên StayFlow không mặc nhiên có nghĩa giao dịch đã được chấp thuận, thanh toán đã hoàn tất hay hóa đơn điện tử hợp lệ đã được phát hành. Trạng thái có hiệu lực được xác định theo thao tác, xác nhận và quy định pháp luật áp dụng.',
        },
        {
          kind: 'p',
          text: 'Khách hàng chịu trách nhiệm về nghĩa vụ thuế, hóa đơn, chứng từ và đối soát của cơ sở lưu trú, trừ công việc DiiD nhận thực hiện theo thỏa thuận hợp lệ. Các nghĩa vụ về thương mại điện tử, nếu phát sinh theo mô hình giao dịch thực tế, được thực hiện theo vai trò pháp lý của từng bên.',
        },
      ],
    },
    {
      id: 'quyen-so-huu-tri-tue',
      number: '10',
      title: 'Quyền sở hữu trí tuệ',
      blocks: [
        {
          kind: 'p',
          text: 'Quyền đối với mã nguồn, kiến trúc, thiết kế, giao diện, tài liệu, nhãn hiệu và các thành phần StayFlow thuộc về chủ sở hữu hoặc bên có quyền cấp phép hợp pháp tương ứng. Không nội dung nào của Điều khoản này làm chuyển quyền sở hữu các tài sản đó cho Khách hàng hoặc Người dùng.',
        },
        {
          kind: 'p',
          text: 'Ngoài phạm vi được phép theo pháp luật hoặc thỏa thuận, người sử dụng không được sao chép, phân phối, cấp lại, sửa đổi, khai thác trái phép mã nguồn hoặc tạo sản phẩm phái sinh từ các thành phần thuộc quyền của DiiD/bên cấp phép.',
        },
        {
          kind: 'p',
          text: 'Dữ liệu, hình ảnh và nội dung do Khách hàng hoặc người sử dụng cung cấp không trở thành tài sản của DiiD chỉ vì được xử lý trên StayFlow. Các bên phải tôn trọng quyền sở hữu trí tuệ và quyền đối với dữ liệu của chủ thể khác.',
        },
        {
          kind: 'p',
          text: 'DiiD có thể sử dụng phản hồi, đề xuất cải tiến để phát triển sản phẩm trong phạm vi pháp luật và thỏa thuận cho phép; không được vì mục đích này mà công bố dữ liệu mật hoặc dữ liệu cá nhân trái căn cứ hợp pháp.',
        },
      ],
    },
    {
      id: 'hanh-vi-bi-cam-va-su-dung-chap-nhan-duoc',
      number: '11',
      title: 'Hành vi bị cấm và sử dụng chấp nhận được',
      blocks: [
        { kind: 'p', text: 'Người sử dụng không được thực hiện hoặc hỗ trợ các hành vi sau:' },
        {
          kind: 'ul',
          items: [
            'Truy cập tài khoản, dữ liệu, phòng, lượt lưu trú, công việc, tin nhắn hoặc tệp nằm ngoài quyền được cấp.',
            'Vượt, vô hiệu hóa hoặc can thiệp trái phép vào xác thực, phân quyền, nhật ký, giới hạn truy cập và cơ chế an toàn của StayFlow.',
            'Phát tán mã độc, gây quá tải, xâm nhập hoặc khai thác lỗ hổng khi không có quyền hoặc không có sự cho phép hợp lệ.',
            'Mạo danh, lừa đảo, quấy rối, xâm phạm quyền riêng tư, danh dự, quyền sở hữu trí tuệ hoặc quyền hợp pháp của người khác.',
            'Thu thập, tải lên, chia sẻ, khai thác hoặc lưu giữ dữ liệu cá nhân và tệp mà mình không có căn cứ hoặc thẩm quyền hợp pháp.',
            'Dùng công cụ tự động, API hoặc tích hợp trái phép để truy xuất dữ liệu hoặc thao tác hàng loạt gây ảnh hưởng đến hệ thống và các chủ thể khác.',
          ],
        },
        {
          kind: 'p',
          text: 'Quy định này không ngăn cản các hoạt động kiểm tra, đánh giá, báo cáo lỗ hổng hoặc thực hiện quyền hợp pháp được DiiD hoặc chủ thể có thẩm quyền cho phép bằng phương thức phù hợp.',
        },
      ],
    },
    {
      id: 'bao-mat-thong-tin',
      number: '12',
      title: 'Bảo mật thông tin',
      blocks: [
        {
          kind: 'p',
          text: 'Các bên có trách nhiệm bảo vệ thông tin mật mà mình nhận được hợp pháp trong quá trình cung cấp hoặc sử dụng StayFlow, giới hạn việc sử dụng trong phạm vi công việc và chỉ tiết lộ cho người cần biết, có nghĩa vụ bảo mật hoặc căn cứ pháp luật phù hợp.',
        },
        {
          kind: 'p',
          text: 'Thông tin mật không bao gồm thông tin đã được công khai hợp pháp; bên nhận đã biết hợp pháp; nhận từ người khác có quyền cung cấp; hoặc tự phát triển độc lập mà không sử dụng thông tin mật của bên còn lại.',
        },
        {
          kind: 'p',
          text: 'Việc tiết lộ thông tin theo yêu cầu hợp pháp của cơ quan có thẩm quyền được thực hiện trong phạm vi cần thiết và theo thủ tục áp dụng. Nghĩa vụ bảo mật và bảo vệ dữ liệu cá nhân tiếp tục có hiệu lực trong thời hạn pháp luật, DPA hoặc Thỏa thuận Dịch vụ yêu cầu.',
        },
      ],
    },
    {
      id: 'tam-ngung-va-cham-dut-dich-vu',
      number: '13',
      title: 'Tạm ngừng và chấm dứt Dịch vụ',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD có thể áp dụng biện pháp hạn chế quyền hoặc tạm ngừng phù hợp khi có căn cứ hợp lý về nguy cơ bảo mật, truy cập trái phép, hành vi vi phạm đáng kể, yêu cầu hợp pháp của cơ quan có thẩm quyền hoặc sự cố cần bảo vệ hệ thống và chủ thể khác.',
        },
        {
          kind: 'p',
          text: 'Khi điều kiện thực tế cho phép, DiiD thông báo lý do và phạm vi ảnh hưởng qua kênh phù hợp; tạo cơ hội để Khách hàng giải trình hoặc khắc phục vi phạm trong thời hạn hợp lý, trừ trường hợp phải xử lý ngay để ngăn ngừa thiệt hại hoặc pháp luật có quy định khác.',
        },
        {
          kind: 'p',
          text: 'Việc chấm dứt đối với Khách hàng được thực hiện theo Thỏa thuận Dịch vụ, thỏa thuận hợp lệ của các bên và quy định pháp luật. Khách lưu trú không trở thành bên ký hợp đồng phần mềm chỉ vì sử dụng PWA hoặc mã QR.',
        },
        {
          kind: 'p',
          text: 'Tạm ngừng hoặc chấm dứt không làm mất nghĩa vụ đã phát sinh về thanh toán, bảo mật, bảo vệ dữ liệu cá nhân, giải quyết tranh chấp và quyền/nghĩa vụ khác có tính chất tiếp tục tồn tại.',
        },
      ],
    },
    {
      id: 'du-lieu-sau-khi-ngung-su-dung',
      number: '14',
      title: 'Dữ liệu sau khi ngừng sử dụng',
      blocks: [
        {
          kind: 'p',
          text: 'Khi Thỏa thuận Dịch vụ chấm dứt, các bên phối hợp xác định phạm vi dữ liệu cần bàn giao, phương thức bàn giao và thời hạn thực hiện theo DPA, Thỏa thuận Dịch vụ, yêu cầu pháp luật và khả năng kỹ thuật được thống nhất. Việc bàn giao có thể bằng chức năng xuất dữ liệu được hỗ trợ hoặc một phương thức phù hợp khác được các bên chấp thuận.',
        },
        {
          kind: 'p',
          text: 'Khách hàng có trách nhiệm bảo đảm việc tiếp tục lưu giữ các hồ sơ thuộc nghĩa vụ pháp lý của cơ sở lưu trú, bao gồm tổ chức nhận và lưu dữ liệu cần thiết sau khi ngừng sử dụng StayFlow. DiiD không mặc nhiên được tiếp tục lưu dữ liệu khách lưu trú để thực hiện nghĩa vụ riêng của Khách hàng khi không còn căn cứ phù hợp.',
        },
        {
          kind: 'p',
          text: 'Sau khi hoàn thành việc bàn giao hoặc khi có căn cứ xóa hợp lệ, DiiD thực hiện xóa, hủy hoặc khử nhận dạng dữ liệu trong phạm vi mình quản lý theo DPA, quy trình áp dụng và yêu cầu pháp luật; dữ liệu trên các bản sao lưu được quản lý và loại bỏ theo vòng đời sao lưu, biện pháp bảo vệ và các trường hợp ngoại lệ hợp pháp tương ứng.',
        },
        {
          kind: 'p',
          text: 'Dữ liệu chỉ được tiếp tục lưu nếu còn căn cứ pháp luật, nghĩa vụ chứng minh giao dịch, bảo vệ quyền hợp pháp hoặc yêu cầu của cơ quan có thẩm quyền; phạm vi, thời hạn và quyền truy cập phải được giới hạn phù hợp. Không được hiểu việc chấm dứt dịch vụ là căn cứ xóa bỏ hồ sơ mà pháp luật yêu cầu Khách hàng tiếp tục lưu.',
        },
        {
          kind: 'p',
          text: 'DiiD không có nghĩa vụ duy trì quyền truy cập StayFlow vô thời hạn sau khi chấm dứt, trừ trường hợp pháp luật hoặc thỏa thuận có hiệu lực quy định khác. Điều khoản này không xác lập thời hạn xóa cố định độc lập với DPA và nghĩa vụ pháp luật.',
        },
      ],
    },
    {
      id: 'trach-nhiem-bao-dam-va-gioi-han-trach-nhiem',
      number: '15',
      title: 'Trách nhiệm, bảo đảm và giới hạn trách nhiệm',
      blocks: [
        {
          kind: 'p',
          text: 'Mỗi bên chịu trách nhiệm tương ứng với nghĩa vụ, hành vi, lỗi và phạm vi kiểm soát của mình. Khách hàng chịu trách nhiệm vận hành cơ sở lưu trú, nội dung nghiệp vụ, quyết định về thông tin và người dùng nội bộ; DiiD chịu trách nhiệm về các phần Dịch vụ và hoạt động xử lý mà mình nhận thực hiện.',
        },
        {
          kind: 'p',
          text: 'DiiD áp dụng các biện pháp cần thiết và phù hợp để cung cấp, bảo vệ, bảo trì, hỗ trợ và khắc phục sự cố thuộc trách nhiệm của DiiD theo thỏa thuận và pháp luật. Không có nội dung nào trong Điều khoản này loại trừ hoặc hạn chế trách nhiệm mà pháp luật không cho phép loại trừ hoặc hạn chế.',
        },
        {
          kind: 'p',
          text: 'Trong phạm vi pháp luật cho phép và có quan hệ nhân quả tương ứng, trách nhiệm đối với thiệt hại phát sinh từ dữ liệu sai, thao tác trái quyền, thiết bị bị xâm nhập, thay đổi độc lập của dịch vụ bên thứ ba hoặc sự kiện bất khả kháng được xác định dựa trên phần lỗi và nghĩa vụ thực tế của từng bên; không tự động miễn trách nhiệm của DiiD đối với lỗi hoặc nghĩa vụ thuộc DiiD.',
        },
        {
          kind: 'p',
          text: 'Mức bồi thường, điều kiện miễn/giảm và cơ chế khắc phục, nếu có, được xác định theo Thỏa thuận Dịch vụ và pháp luật áp dụng. StayFlow là công cụ hỗ trợ vận hành, không thay thế trách nhiệm xác minh khách, quản lý lưu trú, kế toán, thuế hoặc quyết định nghiệp vụ bắt buộc thuộc cơ sở lưu trú.',
        },
      ],
    },
    {
      id: 'sua-doi-thu-tu-uu-tien-hieu-luc-tung-phan-va-chuyen-giao',
      number: '16',
      title: 'Sửa đổi, thứ tự ưu tiên, hiệu lực từng phần và chuyển giao',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD có thể cập nhật Điều khoản để phản ánh thay đổi dịch vụ, mô hình cung cấp, biện pháp bảo mật hoặc quy định pháp luật. Mỗi bản công bố phải có thông tin phiên bản, ngày cập nhật và ngày bắt đầu áp dụng; người sử dụng có thể tiếp cận nội dung đang áp dụng qua kênh công bố chính thức.',
        },
        {
          kind: 'p',
          text: 'Đối với thay đổi ảnh hưởng đáng kể đến quyền hoặc nghĩa vụ của Khách hàng hay Người dùng, DiiD thực hiện thông báo trước bằng phương thức phù hợp. Nội dung sửa đổi không tự làm thay đổi hợp đồng đã ký trái cơ chế sửa đổi của hợp đồng hoặc quy định bảo vệ quyền lợi người tiêu dùng, nếu áp dụng. Trường hợp cần xác nhận chấp thuận mới, DiiD thực hiện cơ chế phù hợp trước khi áp dụng.',
        },
        {
          kind: 'p',
          text: 'Khi có khác biệt về cùng nội dung, quy định bắt buộc của pháp luật được ưu tiên; sau đó áp dụng văn bản riêng được các bên thỏa thuận hợp lệ theo phạm vi điều chỉnh. Về việc xử lý dữ liệu cá nhân giữa DiiD và Khách hàng, DPA được ưu tiên trong nội dung thuộc phạm vi DPA; Thỏa thuận Dịch vụ được ưu tiên đối với điều kiện thương mại riêng; Điều khoản này điều chỉnh các nguyên tắc sử dụng chung.',
        },
        {
          kind: 'p',
          text: 'Nếu một phần của Điều khoản bị xác định vô hiệu hoặc không thể thi hành, phần còn lại vẫn có hiệu lực trong phạm vi pháp luật cho phép, miễn việc tách phần đó không làm thay đổi bản chất quyền và nghĩa vụ chính của các bên.',
        },
        {
          kind: 'p',
          text: 'Khách hàng không được chuyển giao quyền sử dụng hoặc quyền/nghĩa vụ hợp đồng cho bên ngoài trái thỏa thuận hoặc pháp luật. Việc thay đổi người quản lý và nhân sự được ủy quyền nội bộ thực hiện theo cơ chế phân quyền và chỉ dẫn hợp lệ của Khách hàng.',
        },
      ],
    },
    {
      id: 'luat-ap-dung-giai-quyet-tranh-chap-va-lien-he',
      number: '17',
      title: 'Luật áp dụng, giải quyết tranh chấp và liên hệ',
      blocks: [
        {
          kind: 'p',
          text: 'Điều khoản và việc sử dụng StayFlow được điều chỉnh theo pháp luật Việt Nam, trừ trường hợp quy định bắt buộc khác được áp dụng đối với chủ thể hoặc giao dịch cụ thể.',
        },
        {
          kind: 'p',
          text: 'Khi có khiếu nại liên quan đến chức năng, tài khoản hoặc dịch vụ phần mềm do DiiD cung cấp, người gửi có thể liên hệ qua kênh tại khoản 17.4 và nêu nội dung, thông tin cần thiết để xác minh. DiiD tiếp nhận, phản hồi hoặc chuyển đến bộ phận có trách nhiệm theo quy trình áp dụng; các yêu cầu liên quan đến giao dịch lưu trú, hoàn tiền, hàng hóa hoặc dịch vụ của khách sạn trước hết thuộc trách nhiệm giải quyết của cơ sở cung cấp, trừ phạm vi DiiD nhận thực hiện hoặc pháp luật quy định khác.',
        },
        {
          kind: 'p',
          text: 'Đối với yêu cầu về dữ liệu cá nhân, DiiD phối hợp với Khách hàng để chuyển tiếp hoặc xử lý theo vai trò từng bên và thời hạn pháp luật áp dụng. Tranh chấp được ưu tiên giải quyết bằng thương lượng; nếu không đạt được thỏa thuận, các bên có quyền đề nghị cơ quan có thẩm quyền giải quyết theo pháp luật hoặc theo cơ chế giải quyết tranh chấp đã được thỏa thuận hợp lệ.',
        },
        { kind: 'p', text: 'Kênh liên hệ chính thức của DiiD:' },
        {
          kind: 'contact',
          items: [
            { label: 'Tên', value: 'Công ty TNHH Phát triển Trí tuệ số (DiiD).' },
            { label: 'Email', value: 'info@diid.vn', href: 'mailto:info@diid.vn' },
            { label: 'Địa chỉ liên hệ', value: '188 Đường 30 tháng 4, Phường Hòa Cường, Thành phố Đà Nẵng.' },
          ],
        },
        {
          kind: 'p',
          text: 'Thông tin liên hệ được công bố tại thời điểm sử dụng có thể được cập nhật để phản ánh thay đổi hợp pháp; DiiD có trách nhiệm bảo đảm người sử dụng tiếp cận kênh liên hệ còn hiệu lực.',
        },
      ],
    },
  ],
};
