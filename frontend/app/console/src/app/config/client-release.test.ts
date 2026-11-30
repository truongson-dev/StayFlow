import { describe, expect, it } from 'vitest';
import { routerPathname } from './client-release';

describe('routerPathname', () => {
  it('reads a browser path as the router does, without the base path', () => {
    expect(routerPathname('/console/hotel/bookings', '/console')).toBe('/hotel/bookings');
    expect(routerPathname('/console', '/console')).toBe('/');
    expect(routerPathname('/consoles/x', '/console')).toBe('/consoles/x');
    expect(routerPathname('/owner/dashboard', '')).toBe('/owner/dashboard');
  });
});
