import { describe, expect, it } from 'vitest';
import { appUpdateFieldErrors } from './field-errors';

describe('appUpdateFieldErrors', () => {
  it('accepts a dotted version and a numeric build of each platform', () => {
    for (const build of ['1011', '12.3294', '0.1.12.3294'])
      expect(appUpdateFieldErrors({ version: '0.1.11', build })).toEqual({});
    expect(appUpdateFieldErrors({ version: '1.2.3.4', build: '13' })).toEqual({});
  });

  it('refuses a build devices cannot compare', () => {
    for (const build of ['rc_1-a.b', '1.2.3.4.5', '12345678901'])
      expect(appUpdateFieldErrors({ version: '0.1.11', build }).build).toBeDefined();
  });

  it('refuses a malformed version and an empty build', () => {
    expect(appUpdateFieldErrors({ version: 'v1.2', build: '' })).toEqual({
      version: { key: 'Nhập phiên bản dạng số có dấu chấm, ví dụ 0.1.11.' },
      build: { key: 'Nhập mã bản dựng dạng số, ví dụ 3294 hoặc 12.3294.' },
    });
  });
});
