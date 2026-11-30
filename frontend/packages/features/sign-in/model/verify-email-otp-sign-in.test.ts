import { expect, it, vi } from 'vitest';
import { verifyEmailOtpSignIn } from './verify-email-otp-sign-in';

it('verifies once and surfaces a transport failure without replaying the OTP', async () => {
  const signIn = { verifyEmailOtp: vi.fn().mockRejectedValue(new Error('Connection failed')) };
  await expect(verifyEmailOtpSignIn(signIn, '000042')).rejects.toThrow('Connection failed');
  expect(signIn.verifyEmailOtp).toHaveBeenCalledExactlyOnceWith('000042');
});
