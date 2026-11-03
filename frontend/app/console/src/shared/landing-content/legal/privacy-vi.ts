import type { DocumentContent } from '../document';

/* Source: "Chính sách bảo vệ dữ liệu cá nhân.docx".
   Vietnamese source text, transcribed verbatim; clause numbering lives in `number`. */
export const privacyVi: DocumentContent = {
  meta: {
    title: 'Chính sách bảo vệ dữ liệu cá nhân',
    description: 'Áp dụng đối với sản phẩm StayFlow.',
  },
  contactCard: {
    title: 'Bạn cần hỗ trợ về quyền riêng tư?',
    desc: 'Gửi yêu cầu qua email để được hỗ trợ về dữ liệu cá nhân hoặc nội dung của chính sách này.',
    cta: 'Gửi email',
    email: 'info@diid.vn',
  },
  ui: {
    tocHeading: 'Nội dung chính sách',
    tocMobileHeading: 'Mục lục chính sách',
    tocAria: 'Mục lục chính sách',
    anchorLabel: 'Liên kết tới mục',
  },
  sections: [
    {
      id: 'gioi-thieu',
      number: '1',
      title: 'Giới thiệu',
      blocks: [
        {
          kind: 'p',
          text: 'StayFlow là sản phẩm được cung cấp và vận hành bởi Công ty TNHH Phát triển Trí tuệ số (sau đây gọi là “DiiD” hoặc “Chúng tôi”). DiiD tôn trọng quyền riêng tư và cam kết bảo vệ dữ liệu cá nhân của khách hàng, người dùng và các cá nhân có liên quan trong quá trình cung cấp và vận hành StayFlow.',
        },
        {
          kind: 'p',
          text: 'Chính sách bảo vệ dữ liệu cá nhân này (sau đây gọi là “Chính sách”) nhằm giúp các bên liên quan hiểu rõ cách dữ liệu cá nhân được tiếp nhận, sử dụng, lưu trữ, chia sẻ và bảo vệ trong quá trình sử dụng StayFlow.',
        },
        {
          kind: 'p',
          text: 'Trong Chính sách này, “Khách hàng” là tổ chức, doanh nghiệp hoặc cơ sở lưu trú sử dụng StayFlow; “Người dùng” là cá nhân được Khách hàng cấp quyền truy cập và sử dụng StayFlow.',
        },
        {
          kind: 'p',
          text: 'StayFlow là nền tảng hỗ trợ quản lý và vận hành cơ sở lưu trú, có thể bao gồm PMS do DiiD phát triển và cung cấp trong gói dịch vụ tương ứng. StayFlow cũng hỗ trợ kết nối PMS của bên thứ ba theo lựa chọn và sự cho phép của Khách hàng; việc trao đổi dữ liệu giới hạn theo chức năng thực tế được triển khai.',
        },
        {
          kind: 'p',
          text: 'Khi sử dụng PMS do DiiD cung cấp, PMS thuộc cùng phạm vi StayFlow; khi dùng PMS bên thứ ba, phạm vi và vai trò các bên phụ thuộc hợp đồng, kết nối thực tế và chỉ dẫn hợp pháp của Khách hàng.',
        },
        {
          kind: 'p',
          text: 'Trong trường hợp pháp luật yêu cầu phải có sự đồng ý của chủ thể dữ liệu đối với một hoạt động xử lý cụ thể, DiiD hoặc Khách hàng, tùy theo vai trò của mình, sẽ thực hiện việc thông báo và lấy sự đồng ý theo quy định. Việc công bố Chính sách này không thay thế cho sự đồng ý của chủ thể dữ liệu trong những trường hợp pháp luật yêu cầu.',
        },
      ],
    },
    {
      id: 'du-lieu-xu-ly',
      number: '2',
      title: 'Dữ liệu cá nhân được xử lý',
      blocks: [
        {
          kind: 'p',
          text: 'Trong quá trình cung cấp và sử dụng StayFlow, một số dữ liệu cá nhân có thể được xử lý tùy thuộc vào đối tượng sử dụng, phạm vi dịch vụ và cách Khách hàng sử dụng hệ thống.',
        },
        {
          kind: 'p',
          text: 'Đối với khách lưu trú, StayFlow chủ yếu xử lý những dữ liệu cần thiết phục vụ hoạt động vận hành trong thời gian lưu trú, bao gồm thông tin liên quan đến quá trình lưu trú, phòng, yêu cầu sử dụng dịch vụ, quá trình tiếp nhận và xử lý yêu cầu, nội dung trao đổi và các thông tin do khách chủ động cung cấp trong quá trình sử dụng dịch vụ.',
        },
        {
          kind: 'p',
          text: 'Đối với Người dùng thuộc Khách hàng như chủ cơ sở, quản lý, lễ tân và nhân viên, StayFlow có thể xử lý những thông tin cần thiết để xác thực người dùng, quản lý tài khoản, phân quyền, thực hiện công việc và ghi nhận quá trình sử dụng hệ thống.',
        },
        {
          kind: 'p',
          text: 'Trong quá trình vận hành, StayFlow cũng có thể tự động ghi nhận dữ liệu kỹ thuật, nhật ký hoạt động và dữ liệu quy trình nhằm duy trì hoạt động của hệ thống, bảo đảm an toàn, hỗ trợ kiểm tra và xử lý sự cố, đồng thời phục vụ việc phân tích và đánh giá hiệu quả vận hành.',
        },
        {
          kind: 'p',
          text: 'StayFlow chỉ tiếp nhận, đồng bộ, tham chiếu hoặc xử lý dữ liệu từ PMS trong phạm vi cần thiết để cung cấp các chức năng vận hành mà Khách hàng sử dụng và không mặc nhiên sao chép toàn bộ dữ liệu có trong PMS.',
        },
      ],
    },
    {
      id: 'nguon-du-lieu',
      number: '3',
      title: 'Nguồn dữ liệu',
      blocks: [
        {
          kind: 'p',
          text: 'Dữ liệu được xử lý thông qua StayFlow có thể được cung cấp trực tiếp bởi Khách hàng hoặc Người dùng được Khách hàng cấp quyền; được tạo ra trong quá trình khách lưu trú hoặc Người dùng sử dụng StayFlow; được đồng bộ, tiếp nhận hoặc trao đổi từ PMS hoặc hệ thống khác mà Khách hàng cho phép kết nối; hoặc được hệ thống tự động ghi nhận trong quá trình vận hành.',
        },
        {
          kind: 'p',
          text: 'Dữ liệu cũng có thể phát sinh khi người dùng gửi yêu cầu, trao đổi thông tin, cung cấp hình ảnh, video hoặc các nội dung khác thông qua những chức năng được StayFlow hỗ trợ.',
        },
        {
          kind: 'p',
          text: 'DiiD khuyến nghị Khách hàng và Người dùng chỉ cung cấp những dữ liệu cần thiết cho mục đích sử dụng dịch vụ và không đưa giấy tờ tùy thân, dữ liệu nhạy cảm hoặc những thông tin không cần thiết vào nội dung trao đổi, trường thông tin tự do hoặc tệp đính kèm nếu không có nhu cầu và căn cứ phù hợp.',
        },
      ],
    },
    {
      id: 'muc-dich',
      number: '4',
      title: 'Mục đích xử lý dữ liệu',
      blocks: [
        {
          kind: 'p',
          text: 'Dữ liệu cá nhân được xử lý nhằm phục vụ việc cung cấp, vận hành và duy trì StayFlow; hỗ trợ hoạt động vận hành của cơ sở lưu trú; quản lý tài khoản và quyền truy cập; tiếp nhận và xử lý các yêu cầu phát sinh trong thời gian lưu trú; hỗ trợ giao tiếp, điều phối và quản lý công việc; ghi nhận lịch sử nghiệp vụ; phân tích và đánh giá hoạt động vận hành; hỗ trợ kỹ thuật, bảo trì và xử lý sự cố; bảo đảm an toàn của hệ thống; cũng như thực hiện các nghĩa vụ theo thỏa thuận giữa các bên và quy định pháp luật.',
        },
        {
          kind: 'p',
          text: 'Dữ liệu liên quan đến quá trình vận hành có thể được sử dụng để hỗ trợ Khách hàng đánh giá hiệu quả hoạt động, đo lường quá trình xử lý, xác định những điểm cần cải thiện và tối ưu quy trình vận hành.',
        },
      ],
    },
    {
      id: 'nguyen-tac',
      number: '5',
      title: 'Nguyên tắc xử lý dữ liệu',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD xử lý dữ liệu cá nhân đúng mục đích, trong phạm vi cần thiết và phù hợp với vai trò của mình trong từng hoạt động xử lý.',
        },
        {
          kind: 'p',
          text: 'Việc xử lý dữ liệu được thực hiện trên cơ sở sự đồng ý của chủ thể dữ liệu khi pháp luật yêu cầu, theo chỉ dẫn hợp pháp của Khách hàng trong phạm vi dịch vụ DiiD cung cấp hoặc trong các trường hợp khác mà pháp luật cho phép xử lý dữ liệu cá nhân.',
        },
        {
          kind: 'p',
          text: 'Đối với dữ liệu mà Khách hàng quyết định việc thu thập, mục đích sử dụng và phạm vi xử lý, Khách hàng thông thường là Bên kiểm soát dữ liệu cá nhân và DiiD thực hiện việc xử lý dữ liệu trong phạm vi cần thiết để cung cấp StayFlow theo thỏa thuận với Khách hàng.',
        },
        {
          kind: 'p',
          text: 'Đối với những hoạt động mà DiiD trực tiếp quyết định mục đích và cách thức xử lý dữ liệu, DiiD thực hiện các trách nhiệm tương ứng theo quy định pháp luật.',
        },
        {
          kind: 'p',
          text: 'DiiD không tự ý mở rộng phạm vi hoặc mục đích xử lý đối với dữ liệu mà DiiD xử lý thay mặt Khách hàng, trừ trường hợp có thỏa thuận phù hợp hoặc pháp luật có quy định khác.',
        },
      ],
    },
    {
      id: 'bao-ve-du-lieu',
      number: '6',
      title: 'Bảo vệ dữ liệu cá nhân',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD áp dụng các biện pháp kỹ thuật và tổ chức phù hợp nhằm bảo vệ dữ liệu cá nhân khỏi nguy cơ truy cập, sử dụng, thay đổi, tiết lộ hoặc xử lý trái phép.',
        },
        {
          kind: 'p',
          text: 'Các biện pháp bảo vệ được áp dụng phù hợp với tính chất của hệ thống, phạm vi dữ liệu, quyền của người sử dụng và mức độ rủi ro của từng hoạt động xử lý. DiiD thực hiện việc quản lý tài khoản và quyền truy cập, kiểm soát việc trao đổi dữ liệu giữa các thành phần của hệ thống, ghi nhận các hoạt động cần thiết phục vụ kiểm tra và giám sát, đồng thời áp dụng các biện pháp phòng ngừa và xử lý sự cố phù hợp.',
        },
        {
          kind: 'p',
          text: 'DiiD xem xét và điều chỉnh các biện pháp bảo vệ phù hợp với sự thay đổi của sản phẩm, công nghệ, mức độ rủi ro và yêu cầu của pháp luật.',
        },
        {
          kind: 'p',
          text: 'Khách hàng và Người dùng cũng có trách nhiệm bảo vệ thông tin đăng nhập, thiết bị và quyền truy cập thuộc phạm vi quản lý của mình, đồng thời thông báo kịp thời khi phát hiện dấu hiệu bất thường có thể ảnh hưởng đến an toàn dữ liệu.',
        },
        {
          kind: 'p',
          text: 'Khi xảy ra sự cố liên quan đến dữ liệu cá nhân, DiiD sẽ thực hiện các biện pháp cần thiết để xác minh, hạn chế ảnh hưởng, khắc phục sự cố và phối hợp với Khách hàng và các bên liên quan thực hiện nghĩa vụ phù hợp với vai trò của từng bên và quy định pháp luật.',
        },
      ],
    },
    {
      id: 'chia-se-du-lieu',
      number: '7',
      title: 'Chia sẻ và chuyển dữ liệu',
      blocks: [
        {
          kind: 'p',
          text: 'Trong phạm vi cần thiết để cung cấp StayFlow, dữ liệu có thể được chia sẻ hoặc trao đổi với Khách hàng và những Người dùng được Khách hàng cấp quyền; PMS hoặc hệ thống khác mà Khách hàng cho phép kết nối; các nhà cung cấp hạ tầng, công nghệ hoặc dịch vụ hỗ trợ hoạt động của StayFlow; hoặc cơ quan nhà nước có thẩm quyền khi việc cung cấp dữ liệu được thực hiện theo quy định pháp luật.',
        },
        {
          kind: 'p',
          text: 'Việc chia sẻ hoặc trao đổi dữ liệu được giới hạn trong phạm vi cần thiết cho mục đích xử lý tương ứng và phù hợp với vai trò của từng bên.',
        },
        {
          kind: 'p',
          text: 'DiiD thực hiện các biện pháp quản lý và bảo vệ dữ liệu cá nhân phù hợp với tính chất của dữ liệu, mục đích xử lý và quy định của pháp luật. Mọi thay đổi liên quan đến địa điểm lưu trữ hoặc phương thức xử lý dữ liệu cá nhân đều được xem xét, đánh giá và thực hiện theo quy định pháp luật hiện hành.',
        },
      ],
    },
    {
      id: 'luu-tru-va-xoa',
      number: '8',
      title: 'Thời gian lưu trữ và xóa dữ liệu',
      blocks: [
        {
          kind: 'p',
          text: 'Dữ liệu cá nhân được lưu trữ trong thời gian cần thiết để thực hiện mục đích xử lý, cung cấp dịch vụ cho Khách hàng, duy trì hoạt động của hệ thống, thực hiện các nghĩa vụ theo thỏa thuận giữa các bên hoặc đáp ứng yêu cầu lưu trữ theo quy định pháp luật.',
        },
        {
          kind: 'p',
          text: 'Thời gian lưu trữ có thể khác nhau tùy thuộc vào loại dữ liệu, mục đích xử lý, phạm vi dịch vụ và thỏa thuận giữa DiiD với Khách hàng.',
        },
        {
          kind: 'p',
          text: 'Khi Khách hàng ngừng sử dụng StayFlow, việc truy xuất, hoàn trả, lưu giữ, xóa hoặc khử nhận dạng dữ liệu được thực hiện theo thỏa thuận giữa DiiD và Khách hàng, quy trình quản lý dữ liệu áp dụng và quy định pháp luật có liên quan.',
        },
        {
          kind: 'p',
          text: 'Khi dữ liệu không còn cần thiết cho mục đích xử lý và không thuộc trường hợp phải tiếp tục lưu giữ, dữ liệu sẽ được xóa, khử nhận dạng hoặc xử lý bằng phương thức phù hợp.',
        },
      ],
    },
    {
      id: 'quyen-chu-the',
      number: '9',
      title: 'Quyền của chủ thể dữ liệu',
      blocks: [
        {
          kind: 'p',
          text: 'Chủ thể dữ liệu có các quyền đối với dữ liệu cá nhân của mình theo quy định pháp luật về bảo vệ dữ liệu cá nhân, bao gồm quyền được biết về hoạt động xử lý dữ liệu; quyền đồng ý, không đồng ý hoặc rút lại sự đồng ý trong trường hợp áp dụng; quyền tiếp cận và yêu cầu chỉnh sửa dữ liệu; quyền yêu cầu cung cấp hoặc xóa dữ liệu; quyền yêu cầu hạn chế hoặc phản đối việc xử lý; và các quyền khiếu nại, tố cáo, khởi kiện hoặc yêu cầu bồi thường khi có căn cứ theo quy định pháp luật.',
        },
        {
          kind: 'p',
          text: 'Việc thực hiện các quyền của chủ thể dữ liệu phải phù hợp với điều kiện, trình tự và các trường hợp ngoại lệ được pháp luật quy định.',
        },
        {
          kind: 'p',
          text: 'Đối với dữ liệu mà Khách hàng quyết định việc thu thập và xử lý, chủ thể dữ liệu nên gửi yêu cầu đến Khách hàng hoặc cơ sở lưu trú có liên quan. DiiD sẽ phối hợp và hỗ trợ Khách hàng về mặt kỹ thuật trong phạm vi DiiD thực hiện vai trò Bên xử lý dữ liệu cá nhân.',
        },
        {
          kind: 'p',
          text: 'Đối với những hoạt động xử lý dữ liệu mà DiiD trực tiếp chịu trách nhiệm, chủ thể dữ liệu có thể liên hệ với DiiD để thực hiện quyền của mình. DiiD có thể yêu cầu cung cấp các thông tin cần thiết để xác minh danh tính và phạm vi yêu cầu nhằm bảo vệ dữ liệu khỏi việc truy cập, thay đổi, cung cấp hoặc xóa trái phép.',
        },
      ],
    },
    {
      id: 'trach-nhiem',
      number: '10',
      title: 'Trách nhiệm của Khách hàng và DiiD',
      blocks: [
        {
          kind: 'p',
          text: 'Khách hàng có trách nhiệm bảo đảm việc thu thập, cung cấp và sử dụng dữ liệu thông qua StayFlow được thực hiện đúng mục đích và phù hợp với quy định pháp luật; quản lý tài khoản và quyền truy cập của Người dùng; thực hiện việc thông báo hoặc lấy sự đồng ý của chủ thể dữ liệu khi pháp luật yêu cầu; và phối hợp với DiiD trong quá trình giải quyết yêu cầu của chủ thể dữ liệu hoặc xử lý sự cố.',
        },
        {
          kind: 'p',
          text: 'Trường hợp Khách hàng cho phép StayFlow kết nối với PMS hoặc hệ thống khác, Khách hàng có trách nhiệm bảo đảm mình có quyền hợp pháp để thiết lập kết nối, cho phép trao đổi dữ liệu và cung cấp các quyền truy cập cần thiết phục vụ việc tích hợp.',
        },
        {
          kind: 'p',
          text: 'DiiD chỉ tiếp nhận và xử lý dữ liệu từ PMS hoặc hệ thống được tích hợp trong phạm vi cần thiết để cung cấp StayFlow và theo phạm vi kết nối được Khách hàng cho phép.',
        },
        {
          kind: 'p',
          text: 'Khách hàng và Người dùng không nên sử dụng StayFlow để nhập hoặc lưu trữ những dữ liệu vượt quá phạm vi cần thiết cho hoạt động của sản phẩm. Đặc biệt, nội dung trao đổi, trường thông tin tự do hoặc tệp đính kèm không nên được sử dụng để lưu trữ giấy tờ tùy thân hoặc dữ liệu nhạy cảm nếu không thực sự cần thiết và không có căn cứ phù hợp.',
        },
        {
          kind: 'p',
          text: 'Trong phạm vi vai trò của mình, DiiD có trách nhiệm xử lý dữ liệu đúng mục đích và phạm vi đã xác lập; áp dụng các biện pháp bảo vệ phù hợp; kiểm soát quyền truy cập; phối hợp với Khách hàng trong việc thực hiện quyền của chủ thể dữ liệu và xử lý sự cố; đồng thời thực hiện các nghĩa vụ khác theo quy định pháp luật.',
        },
        {
          kind: 'p',
          text: 'Khi DiiD là Bên xử lý dữ liệu cá nhân, DiiD không tự ý sử dụng dữ liệu do Khách hàng kiểm soát cho một mục đích độc lập không liên quan đến việc cung cấp StayFlow, trừ trường hợp có căn cứ và thỏa thuận phù hợp hoặc pháp luật có quy định khác.',
        },
      ],
    },
    {
      id: 'lien-he',
      number: '11',
      title: 'Liên hệ',
      blocks: [
        {
          kind: 'p',
          text: 'Mọi thắc mắc liên quan đến Chính sách này hoặc yêu cầu thực hiện quyền đối với hoạt động xử lý dữ liệu do DiiD trực tiếp chịu trách nhiệm có thể được gửi đến Công ty TNHH Phát triển Trí tuệ số qua:',
        },
        {
          kind: 'contact',
          items: [
            { label: 'Email', value: 'info@diid.vn', href: 'mailto:info@diid.vn' },
            { label: 'Địa chỉ', value: '188 Đường 30 tháng 4, Phường Hòa Cường, Thành phố Đà Nẵng.' },
          ],
        },
        {
          kind: 'p',
          text: 'Đối với dữ liệu được xử lý theo yêu cầu của một cơ sở lưu trú cụ thể, chủ thể dữ liệu nên liên hệ với cơ sở lưu trú có liên quan để yêu cầu được tiếp nhận và xử lý đúng thẩm quyền. DiiD sẽ phối hợp với Khách hàng trong phạm vi cần thiết.',
        },
      ],
    },
    {
      id: 'thay-doi',
      number: '12',
      title: 'Thay đổi chính sách',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD có thể cập nhật Chính sách này để phản ánh những thay đổi về sản phẩm, hoạt động xử lý dữ liệu, công nghệ hoặc yêu cầu pháp luật.',
        },
        {
          kind: 'p',
          text: 'Phiên bản cập nhật sẽ được công bố thông qua website hoặc các kênh phù hợp và ghi rõ ngày có hiệu lực.',
        },
        {
          kind: 'p',
          text: 'Trong trường hợp việc cập nhật làm phát sinh mục đích xử lý mới hoặc hoạt động xử lý mà pháp luật yêu cầu sự đồng ý của chủ thể dữ liệu, DiiD hoặc Khách hàng, tùy theo vai trò của mình, sẽ thực hiện việc thông báo và lấy sự đồng ý phù hợp trước khi tiến hành hoạt động đó.',
        },
      ],
    },
  ],
};
