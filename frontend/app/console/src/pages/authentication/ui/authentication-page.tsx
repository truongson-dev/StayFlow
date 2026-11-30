import { useState } from 'react';
import { Text } from '@di/ui';
import { SwappingPanels, PanelContent } from '@di/ui/desktop.web';
import type { RecoverPassword } from '@repo/features/recover-password';
import { useConsoleText } from '@/shared/i18n';
import { BrandMark, LanguageMenu } from '@/shared/ui';
import { PasswordRecoveryForm } from './password-recovery-form';
import { SignInForm, type SignInFlow } from './sign-in-form';
import styles from './authentication.module.css';

type AccountType = 'CONSOLE' | 'ADMIN';
type AuthenticationPageProps = {
  type: AccountType;
  recovery: RecoverPassword;
  /** Every account type proves its password, then an email OTP; Staff duty remains a separate action. */
  signIn: SignInFlow;
};

const copy = {
  CONSOLE: {
    eyebrow: 'VẬN HÀNH KHÁCH SẠN',
    description: 'Theo dõi đặt phòng, phối hợp công việc và chăm sóc khách trong suốt kỳ lưu trú.',
    title: 'Đăng nhập StayFlow',
    subtitle: 'Dùng email và mật khẩu của bạn để tiếp tục.',
    placeholder: 'ten@khachsan.vn',
  },
  ADMIN: {
    eyebrow: '03 / ADMIN',
    description: 'Quản lý đối tác, phân quyền và hỗ trợ sản phẩm.',
    role: 'Quản trị viên',
    title: 'Đăng nhập quản trị viên',
    subtitle: 'Không gian quản trị và hỗ trợ sản phẩm.',
    placeholder: 'ten@diid.vn',
  },
} as const;

export function AuthenticationPage({ type, recovery, signIn }: AuthenticationPageProps) {
  const [recovering, setRecovering] = useState(false);
  const { t } = useConsoleText();
  const text = copy[type];
  return (
    <div className={styles.scene}>
      <div className={styles.layout}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <BrandMark size={60} />
            <div>
              <strong>StayFlow</strong>
              <span className={styles.consoleLabel}>CONSOLE</span>
            </div>
          </div>
          <LanguageMenu />
        </header>
        <main className={styles.content}>
          <SwappingPanels
            swapped={false}
            first={
              <PanelContent key={type}>
                <section className={styles.intro} aria-label={t('Giới thiệu')}>
                  <Text className={styles.eyebrow}>{t(text.eyebrow)}</Text>
                  <div className={styles.story}>
                    <div className={styles.headline}>
                      {t('Mọi chi tiết.')}
                      <br />
                      {t('Một nơi')}
                      <em>{t('quản lý.')}</em>
                    </div>
                    <Text fontSize={15} lineHeight={24} className={styles.lede}>
                      {t(text.description)}
                    </Text>
                  </div>
                </section>
              </PanelContent>
            }
            second={
              recovering ? (
                <PasswordRecoveryForm key={type} type={type} recovery={recovery} onBack={() => setRecovering(false)} />
              ) : (
                <SignInForm
                  type={type}
                  text={text}
                  flow={signIn}
                  onForgot={() => {
                    recovery.reset();
                    setRecovering(true);
                  }}
                />
              )
            }
          />
        </main>
      </div>
    </div>
  );
}
