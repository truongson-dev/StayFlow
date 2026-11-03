import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { ConsoleRuntime } from '../providers/runtime';

/** The workspace sign-out: its confirmation dialog, the request and a failure that already cleared this device. */
export function useSignOut(runtime: ConsoleRuntime) {
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const logout = useMutation({
    mutationFn: runtime.signOut,
    retry: false,
    gcTime: 0,
    onError: () => setLogoutFailed(true),
  });
  return {
    logout,
    logoutFailed,
    logoutOpen,
    setLogoutOpen,
    /** The shell's sign-out entry asks first; a previous failure is forgotten. */
    open: () => {
      setLogoutFailed(false);
      logout.reset();
      setLogoutOpen(true);
    },
  };
}

export type SignOut = ReturnType<typeof useSignOut>;
