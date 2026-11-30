import { createContext, useContext } from 'react';
import type { HttpClient } from '@repo/shared/api';

export const LandingHttpClientContext = createContext<HttpClient | null>(null);

export function useLandingHttpClient() {
  const client = useContext(LandingHttpClientContext);
  if (!client) throw new Error('Landing API provider is missing');
  return client;
}
