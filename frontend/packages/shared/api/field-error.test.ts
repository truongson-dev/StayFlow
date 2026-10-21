import { describe, expect, it } from 'vitest';
import { ApiRequestError } from './http-client';
import { apiErrorField } from './field-error';

describe('apiErrorField', () => {
  const http = (params?: Record<string, string | number | boolean>) =>
    new ApiRequestError({ kind: 'http', status: 400, message: 'invalid', code: 'INVALID_INPUT', params });

  it('reads the field a failed request names', () => {
    expect(apiErrorField(http({ field: 'email' }))).toBe('email');
  });

  it('is undefined without a usable field', () => {
    expect(apiErrorField(http())).toBeUndefined();
    expect(apiErrorField(http({ field: ' ' }))).toBeUndefined();
    expect(apiErrorField(http({ field: 3 }))).toBeUndefined();
    expect(apiErrorField(new ApiRequestError({ kind: 'network', message: 'offline' }))).toBeUndefined();
    expect(apiErrorField(new Error('x'))).toBeUndefined();
  });
});
