import { describe, expect, it } from 'vitest';
import { resolveDevServerEnvironment } from './dev-server';

describe('extension dev network environment', () => {
  it('keeps the advertised localhost tunnel separate from the tailnet listener', () => {
    expect(
      resolveDevServerEnvironment({
        WXT_DEV_SERVER_HOST: '100.78.55.65',
        WXT_DEV_SERVER_PORT: '3012',
        WXT_DEV_SERVER_ORIGIN: 'http://localhost:3015',
      }),
    ).toEqual({ host: '100.78.55.65', port: 3012, origin: 'http://localhost:3015', strictPort: true });
  });
  it('rejects the remote script origin that Chrome MV3 refuses to install', () => {
    expect(() => resolveDevServerEnvironment({ WXT_DEV_SERVER_ORIGIN: 'http://100.78.55.65:3000' })).toThrow(
      'Chrome MV3',
    );
  });
  it.each(['0', '65536', 'abc', '3000.5'])('rejects invalid port %s', (port) => {
    expect(() => resolveDevServerEnvironment({ WXT_DEV_SERVER_PORT: port })).toThrow('WXT_DEV_SERVER_PORT');
  });
});
