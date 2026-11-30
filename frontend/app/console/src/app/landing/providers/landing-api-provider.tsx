import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { LandingHttpClientContext } from '@/shared/landing-api';
import { consoleTelemetry } from '../../providers/client-telemetry';

export function LandingApiProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const [client] = useState(() =>
    createHttpClient({
      baseUrl: window.location.origin,
      getLanguage: () => document.documentElement.lang,
      telemetry: consoleTelemetry(window.location.origin),
    }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <LandingHttpClientContext.Provider value={client}>{children}</LandingHttpClientContext.Provider>
    </QueryClientProvider>
  );
}
