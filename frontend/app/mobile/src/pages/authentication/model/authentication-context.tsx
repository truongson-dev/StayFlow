import { createContext, useContext } from 'react';
import type { AuthenticationPageProps } from '../ui/authentication-page';

export const AuthenticationPageContext = createContext<AuthenticationPageProps | null>(null);
export function useAuthenticationPage() {
  const value = useContext(AuthenticationPageContext);
  if (!value) throw new Error('Authentication app must provide the page state');
  return value;
}
