import { beforeEach, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => ({ show: vi.fn() }));
vi.mock('@di/ui', () => ({ useAppToast: () => toast }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (key: string) => key }) }));
import { useExistingLoginNotice } from './use-existing-login-notice';

beforeEach(() => toast.show.mockClear());

it('says an account joined the login its email already had, once, as information', () => {
  useExistingLoginNotice()({ usesExistingLogin: true });
  expect(toast.show).toHaveBeenCalledExactlyOnceWith({
    id: 'existing-login',
    tone: 'info',
    message: 'Email này đã có tài khoản StayFlow. Người dùng đăng nhập bằng mật khẩu hiện có.',
  });
});

it.each([{ usesExistingLogin: false }, {}])('stays silent when the email got a login of its own: %j', (created) => {
  useExistingLoginNotice()(created);
  expect(toast.show).not.toHaveBeenCalled();
});
