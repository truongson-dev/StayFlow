import { describe, expect, it } from 'vitest';
import { apiHostPermissions } from './host-permissions';

describe('extension API host permissions', () => {
  it('grants only the configured scheme and origin, including a development port', () => {
    expect(apiHostPermissions('https://api.example.com/api/v1')).toEqual(['https://api.example.com/*']);
    expect(apiHostPermissions('http://localhost:8080/api')).toEqual(['http://localhost:8080/*']);
  });
  it('does not grant access for the placeholder or accept unsafe URL schemes', () => {
    expect(apiHostPermissions('https://example.invalid')).toEqual([]);
    expect(() => apiHostPermissions('file:///tmp/api')).toThrow();
    expect(() => apiHostPermissions('https://user:password@example.com')).toThrow();
  });
});
