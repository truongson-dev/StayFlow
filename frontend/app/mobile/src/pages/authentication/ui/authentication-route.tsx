import { useAuthenticationPage } from '../model/authentication-context';
import { AuthenticationPage } from './authentication-page';

export function AuthenticationRoute() {
  return <AuthenticationPage {...useAuthenticationPage()} />;
}
