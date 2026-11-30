/* global LOCALE, output */
// Vietnamese is the canonical language for the Android device suite.
if (LOCALE !== 'vi') throw new Error('Unsupported test locale');
output.ui = {
  signIn: 'Đăng nhập',
  verifyTitle: 'Xác minh đăng nhập',
  verify: 'Xác minh',
  code: 'Mã xác minh',
  shift: 'Chọn thời lượng làm việc.',
  hours: '{0} giờ',
  endShift: 'Kết ca',
  confirmEndShift: 'Xác nhận kết thúc ca',
  tasks: 'Công việc',
  channels: 'Bộ đàm',
  claim: 'Nhận việc',
  complete: 'Hoàn thành công việc',
  submitEvidence: 'Xác nhận hoàn thành',
  completed: 'Đã hoàn thành',
  library: 'Thư viện',
  settings: 'Cài đặt',
  language: 'Ngôn ngữ',
  close: 'Đóng',
  logout: 'Đăng xuất',
  confirmLogout: 'Xác nhận',
  invalid: 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.',
  networkError: 'Chưa thể hoàn tất. Kiểm tra kết nối và thử lại.',
  chat: 'Trao đổi',
  request: 'Yêu cầu',
  notifications: 'Thông báo',
  notificationButton: 'Thông báo, {0} chưa đọc',
  back: 'Quay lại',
  send: 'Gửi',
  message: 'Tin nhắn',
};
output.languageLabel = 'Tiếng Việt';
output.hours = output.ui.hours.replace('{0}', '4');
output.messageInput = 'Nội dung tin nhắn';
output.noNotifications = 'Không có thông báo.';
output.doing = 'Đang xử lý.*';
output.readAll = 'Đọc tất cả';
output.notificationTarget = 'Tin nhắn từ thông báo';
