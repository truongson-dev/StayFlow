import { useSyncExternalStore, type PropsWithChildren } from 'react';
import { useAppRuntime } from '../providers';
import { AuthenticationApp } from './authentication-app';
import { WorkspaceApp } from './workspace-app';

export function MobileApp({ children }: PropsWithChildren) {
  const runtime = useAppRuntime();
  const state = useSyncExternalStore(runtime.sessionStore.subscribe, runtime.sessionStore.getState);
  const transition = useSyncExternalStore(runtime.subscribeTransition, runtime.getTransition);
  // OTP establishes the session before its workspace queries finish preparing. Keep the verification surface mounted
  // through that transition so the account skeleton cannot flash for a frame before the populated workspace appears.
  const workspacePrepared = transition !== 'verify-email-otp';
  return state.session && workspacePrepared ? (
    <WorkspaceApp key={state.scopeId} />
  ) : (
    <AuthenticationApp>{children}</AuthenticationApp>
  );
}
