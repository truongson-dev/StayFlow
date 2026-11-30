import { describe, expect, it } from 'vitest';
import { pwaBackendOrigin } from './server';
describe('guest server proxy configuration', () => {
  it('requires explicit environment configuration instead of choosing a backend', () => {
    expect(() => pwaBackendOrigin(undefined)).toThrow('PWA_API_BASE_URL is required');
    expect(() => pwaBackendOrigin(' ')).toThrow('PWA_API_BASE_URL is required');
  });
  it.each([
    'ftp://backend',
    'https://user:secret@backend',
    'https://backend/api',
    'https://backend?token=secret',
    'https://backend/#secret',
    'invalid',
  ])('rejects unsafe origin without echoing input', (input) => {
    expect(() => pwaBackendOrigin(input)).toThrow(
      'PWA_API_BASE_URL must be a credential-free HTTP(S) backend origin without an API path',
    );
  });
  it('supports a configured container or HTTPS backend with no API suffix', () => {
    expect(pwaBackendOrigin('http://backend:8080/')).toBe('http://backend:8080');
    expect(pwaBackendOrigin('https://backend.example:10119')).toBe('https://backend.example:10119');
  });
});
