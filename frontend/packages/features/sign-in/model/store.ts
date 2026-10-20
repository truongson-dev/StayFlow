import { createStore } from 'zustand/vanilla';

export interface SignInState {
  status: 'idle' | 'authenticated' | 'requesting-otp' | 'otp-required' | 'verifying-otp';
  challengeId: string | null;
}

export function createSignInStore() {
  return createStore<SignInState>()(() => ({ status: 'idle', challengeId: null }));
}
