import { describe, expect, it } from 'vitest';
import { systemFlagInputSchema } from './configure';
import { systemFlagFieldErrors } from './field-errors';

describe('system flag field errors', () => {
  it('asks to choose on or off', () => {
    expect(systemFlagFieldErrors(null).enabled).toEqual({ key: 'Chọn bật hoặc tắt trước khi lưu.' });
    expect(systemFlagFieldErrors(false)).toEqual({});
  });

  it('never lets the schema refuse the flag without a field error', () => {
    expect(systemFlagInputSchema.safeParse({ enabled: null }).success).toBe(false);
    expect(Object.keys(systemFlagFieldErrors(null))).toEqual(['enabled']);
  });
});
