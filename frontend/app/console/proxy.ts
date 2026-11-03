export { consoleRouteResponse as proxy } from '@/app/config';

// Static assets, public landing pages and API/release reads keep their own route handlers.
export const config = {
  matcher: ['/((?!api(?:/|$)|_next(?:/|$)|_not-found(?:/|$)|landing-page(?:/|$)|client-release(?:/|$)|.*\\.[^/]+$).*)'],
};
