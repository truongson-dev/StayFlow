import type { SignIn } from './create-sign-in';

/** Email verification completes login; no duty changes happen during authentication. */
export async function verifyEmailOtpSignIn(signIn: Pick<SignIn, 'verifyEmailOtp'>, code: string) {
  await signIn.verifyEmailOtp(code);
}
