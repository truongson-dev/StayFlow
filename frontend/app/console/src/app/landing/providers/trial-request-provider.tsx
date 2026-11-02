import { useEffect, useState, type ReactNode } from 'react';
import { observeClientErrors } from '@repo/shared/api';
import { TrialRequestContext } from '@/widgets/landing-contact';
import { consoleTelemetry } from '../../providers/client-telemetry';
import { createTrialRequestPort } from './trial-request-port';

export function TrialRequestProvider({ children }: { children: ReactNode }) {
  const [port] = useState(() =>
    createTrialRequestPort(
      window.location.origin,
      undefined,
      () => document.documentElement.lang,
      consoleTelemetry(window.location.origin),
    ),
  );
  // The landing page is its own tree outside ConsoleProvider, so it counts its own uncaught errors.
  useEffect(() => observeClientErrors(consoleTelemetry(window.location.origin), window), []);
  return <TrialRequestContext.Provider value={port}>{children}</TrialRequestContext.Provider>;
}
