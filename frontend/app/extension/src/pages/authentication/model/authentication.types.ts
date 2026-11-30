import type { ReactNode } from 'react';
import type { Locale, Message } from '@repo/shared/i18n';
import type { Identity } from '@repo/entities/session';
import type { MyAccess } from '@repo/entities/access';

export type AuthStep =
  'sign-in' | 'verify-login' | 'forgot-password' | 'verify-recovery' | 'new-password' | 'password-updated' | 'session';
export type AuthLocale = Locale;
export interface AuthFields {
  email: string;
  password: string;
  recoveryEmail: string;
  code: string;
  newPassword: string;
  confirmation: string;
  rememberEmail: boolean;
}
export interface AuthenticationPageProps {
  step: AuthStep;
  locale: AuthLocale;
  /** `name` is empty while no hotel is known (before sign-in). */
  hotel: { id: string; name: string };
  fields: AuthFields;
  busy: boolean;
  /** The sign-in code is being checked; `busy` alone also covers other work such as a resend. */
  verifying: boolean;
  /** Vietnamese source copy, translated when rendered. */
  error: string | null;
  notice: Message | null;
  helpOpen: boolean;
  languageOpen: boolean;
  discardOpen: boolean;
  resendSeconds: number;
  otpLength: number;
  passwordLongEnough: boolean;
  passwordMatches: boolean;
  session: {
    identity: Identity | undefined;
    access: MyAccess | undefined;
    loading: boolean;
    failed: boolean;
    message?: string;
  } | null;
  onField: <K extends keyof AuthFields>(name: K, value: AuthFields[K]) => void;
  onDismissError: () => void;
  onSubmit: () => void;
  onBack: () => void;
  onForgotPassword: () => void;
  onResend: () => void;
  onChangeEmail: () => void;
  onReturnLogin: () => void;
  onHelp: () => void;
  onLanguageMenu: () => void;
  onLocale: (locale: AuthLocale) => void;
  onDiscard: () => void;
  onKeepEditing: () => void;
  onSignOut: () => void;
  onRetrySession: () => void;
  /** An account that belongs in the Console (Owner, Agency), when the session cannot go on without a hotel. */
  onOpenConsole?: () => void;
  /** "Phiên bản X · Kiểm tra cập nhật" under the sign-in form. */
  updateFooter?: ReactNode;
}
