import type { Message } from '@repo/shared/i18n';
export type AuthStep =
  'sign-in' | 'verify-login' | 'forgot-password' | 'verify-recovery' | 'new-password' | 'password-updated' | 'verified';
export interface AuthFields {
  email: string;
  password: string;
  recoveryEmail: string;
  code: string;
  newPassword: string;
  confirmation: string;
}
export interface AuthenticationView {
  step: AuthStep;
  fields: AuthFields;
  rememberEmail: boolean;
  busy: boolean;
  /** The sign-in code is being checked; `busy` alone also covers other work such as a resend. */
  verifying: boolean;
  error: Message | null;
  notice: Message | null;
  resendSeconds: number;
  /** The current step's request would be accepted (and no cooldown runs); the page shows problems on press. */
  submittable: boolean;
  passwordValid: boolean;
  passwordMatches: boolean;
}
