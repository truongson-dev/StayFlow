import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
const script = (name) => readFileSync(new URL(`helpers/${name}.js`, import.meta.url), 'utf8');
const message = (ID, recipient = 'anh.dang@annhien.diid.vn') => ({ ID, To: [{ Address: recipient }] });
function mailbox(locale, text, messages = [message('new')], before = ['old'], status = 200) {
  return {
    LOCALE: locale,
    MAIL_URL: 'http://127.0.0.1:18782',
    output: { mailBefore: before, loginCode: 'stale' },
    http: {
      get: (url) => ({ status, body: JSON.stringify(url.endsWith('/messages') ? { messages } : { Text: text }) }),
    },
  };
}
describe('Maestro Vietnamese OTP helper', () => {
  it('reads a fresh Vietnamese message and retains leading zero', () => {
    const context = mailbox('vi', 'Kính gửi Anh/Chị,\n\nMã xác minh: 012345\nMã có hiệu lực trong 10 phút.', [
      message('old'),
      message('unrelated', 'tung.nguyen@songhan.diid.vn'),
      message('new'),
    ]);
    runInNewContext(script('mail-code'), context);
    expect(context.output.loginCode).toBe('012345');
  });
  it.each([
    ['stale ID', mailbox('vi', 'Mã xác minh: 123456', [message('old')])],
    ['wrong recipient', mailbox('vi', 'Mã xác minh: 123456', [message('new', 'other@example.test')])],
    ['wrong language', mailbox('vi', 'Verification code: 123456')],
    ['too few digits', mailbox('vi', 'Mã xác minh: 12345')],
    ['too many digits', mailbox('vi', 'Mã xác minh: 1234567')],
    ['ambiguous messages', mailbox('vi', 'Mã xác minh: 123456', [message('a'), message('b')])],
    ['HTTP failure', mailbox('vi', 'Mã xác minh: 123456', [], [], 500)],
    ['missing snapshot', mailbox('vi', 'Mã xác minh: 123456', [], null)],
  ])('rejects %s without leaking a previous code', (_, context) => {
    expect(() => runInNewContext(script('mail-code'), context)).toThrow();
    expect(context.output.loginCode).toBeNull();
  });
  it('captures old mail before submitting the UI form', () => {
    const context = mailbox('vi', '', [message('a'), message('b')]);
    runInNewContext(script('mail-snapshot'), context);
    expect(context.output.mailBefore).toEqual(['a', 'b']);
    expect(context.output.loginCode).toBeNull();
  });
});
describe('Maestro UI expectations', () => {
  it('uses Vietnamese selectors and shift labels', () => {
    const context = { LOCALE: 'vi', output: {} };
    runInNewContext(script('locale'), context);
    expect(context.output).toMatchObject({
      languageLabel: 'Tiếng Việt',
      hours: '4 giờ',
      readAll: 'Đọc tất cả',
      notificationTarget: 'Tin nhắn từ thông báo',
      doing: 'Đang xử lý.*',
      messageInput: 'Nội dung tin nhắn',
      noNotifications: 'Không có thông báo.',
      ui: {
        signIn: 'Đăng nhập',
        shift: 'Chọn thời lượng làm việc.',
        tasks: 'Công việc',
        channels: 'Bộ đàm',
        settings: 'Cài đặt',
        logout: 'Đăng xuất',
        confirmLogout: 'Xác nhận',
      },
    });
  });
  it('rejects unsupported locale instead of silently testing Vietnamese', () => {
    expect(() => runInNewContext(script('locale'), { LOCALE: 'fr', output: {} })).toThrow();
  });
});
