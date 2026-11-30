import { useMutation } from '@tanstack/react-query';
import type { SignOut } from './create-sign-out';

export function useSignOut(signOut: SignOut) {
  return useMutation({ mutationKey: ['sign-out'], mutationFn: signOut.signOut, retry: false, gcTime: 0 });
}
