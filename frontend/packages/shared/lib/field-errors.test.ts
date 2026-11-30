import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { codesToFieldErrors, translateFieldErrors, zodFieldErrors } from './field-errors';

const schema = z.object({
  code: z
    .string()
    .min(2)
    .regex(/^[A-Z]+$/),
  name: z.string().min(1),
  nested: z.object({ inner: z.string().min(1) }),
});
const order = ['name', 'code'] as const;

describe('zodFieldErrors', () => {
  it('maps the first issue of each listed field to its copy, in the given order, never the Zod message', () => {
    const result = schema.safeParse({ code: 'a', name: '', nested: { inner: '' } });
    const errors = zodFieldErrors(result.error, order, {
      name: { key: 'Nhập tên.' },
      code: (issue) => (issue.code === 'too_small' ? { key: 'Mã quá ngắn.' } : { key: 'Mã chỉ gồm A–Z.' }),
    });
    expect(errors).toEqual({ name: { key: 'Nhập tên.' }, code: { key: 'Mã quá ngắn.' } });
    expect(Object.keys(errors)).toEqual(['name', 'code']);
    expect(JSON.stringify(errors)).not.toContain('Too small');
  });

  it('chooses copy from the issue and names a refusal no field owns in a development warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const result = schema.safeParse({ code: 'ab', name: 'x', nested: { inner: '' } });
    expect(
      zodFieldErrors(result.error, order, { name: { key: 'n' }, code: () => ({ key: 'Mã chỉ gồm A–Z.' }) }),
    ).toEqual({ code: { key: 'Mã chỉ gồm A–Z.' } });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"nested.inner"'));
    warn.mockRestore();
  });

  it('places nested and union refusals on the field `at` names for their path', () => {
    const booker = z.union([
      z.object({ guestId: z.string().min(1) }),
      z.object({ guest: z.object({ name: z.string().min(1) }) }),
    ]);
    const result = z
      .object({ note: z.string().max(3) })
      .and(booker)
      .safeParse({ note: 'long', guest: { name: '' } });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errors = zodFieldErrors(
      result.error,
      ['booker', 'note'] as const,
      { booker: (issue) => ({ key: issue.path.join('.') }), note: { key: 'Tối đa 3 ký tự.' } },
      (path) => (path[0] === 'note' ? 'note' : 'booker'),
    );
    expect(errors).toEqual({ booker: { key: 'guest.name' }, note: { key: 'Tối đa 3 ký tự.' } });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('returns nothing for a valid draft', () => {
    expect(zodFieldErrors(undefined, order, { name: { key: 'n' }, code: { key: 'c' } })).toEqual({});
  });
});

describe('codesToFieldErrors', () => {
  it('maps known codes to their field, keeping the first code of each field', () => {
    const errors = codesToFieldErrors(['NAME_REQUIRED', 'UNKNOWN', 'NAME_TOO_LONG', 'ROOM_REQUIRED'], {
      NAME_REQUIRED: { field: 'name', message: { key: 'Nhập tên.' } },
      NAME_TOO_LONG: { field: 'name', message: { key: 'Tên quá dài.' } },
      ROOM_REQUIRED: { field: 'room', message: { key: 'Chọn phòng.' } },
    });
    expect(errors).toEqual({ name: { key: 'Nhập tên.' }, room: { key: 'Chọn phòng.' } });
  });
});

describe('translateFieldErrors', () => {
  it('words every problem with the app translator', () => {
    expect(translateFieldErrors({ name: { key: 'Nhập tên.' } }, (message) => `[${message.key}]`)).toEqual({
      name: '[Nhập tên.]',
    });
  });
});
